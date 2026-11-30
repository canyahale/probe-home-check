// Local-first storage. Photos live in IndexedDB on the device and NEVER leave
// it. Spots and visits live in localStorage, and mirror to Firestore (JSON
// only) when Firebase is configured and the user is signed in anonymously.
// The public share link reads the report from Firestore; the photo is never
// part of it.
import { openDB, type IDBPDatabase } from 'idb';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import { getFirebaseDb, ensureAnonymousAuth } from './firebase';
import { SpotSchema, VisitSchema, type Spot, type Visit } from './schema';

const SPOTS_KEY = 'phc:spots';
const VISITS_KEY = 'phc:visits';

let photoDb: Promise<IDBPDatabase> | null = null;
function getPhotoDb(): Promise<IDBPDatabase> {
  if (!photoDb) {
    photoDb = openDB('probe-home-check', 1, {
      upgrade(db) {
        db.createObjectStore('photos');
      },
    });
  }
  return photoDb;
}

export async function savePhoto(file: Blob): Promise<string> {
  const id = crypto.randomUUID();
  const db = await getPhotoDb();
  await db.put('photos', file, id);
  return id;
}

export async function getPhoto(id: string): Promise<Blob | undefined> {
  const db = await getPhotoDb();
  return (await db.get('photos', id)) as Blob | undefined;
}

export async function photoUrl(id: string): Promise<string | null> {
  const blob = await getPhoto(id);
  if (!blob) return null;
  return URL.createObjectURL(blob);
}

function loadJson<T>(key: string, schema: { parse: (v: unknown) => T }): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const arr = JSON.parse(raw) as unknown[];
    const out: T[] = [];
    for (const item of arr) {
      try {
        out.push(schema.parse(item));
      } catch {
        // drop corrupt records rather than breaking the app
      }
    }
    return out;
  } catch {
    return [];
  }
}

export function loadSpots(): Spot[] {
  return loadJson(SPOTS_KEY, SpotSchema);
}
export function loadVisits(): Visit[] {
  return loadJson(VISITS_KEY, VisitSchema);
}

function saveLocal(spots: Spot[], visits: Visit[]): void {
  localStorage.setItem(SPOTS_KEY, JSON.stringify(spots));
  localStorage.setItem(VISITS_KEY, JSON.stringify(visits));
}

/** Best-effort Firestore mirror (JSON only, never photos). Silent on failure. */
async function mirrorToFirestore(spot: Spot, visit: Visit): Promise<void> {
  try {
    const db = getFirebaseDb();
    const uid = await ensureAnonymousAuth();
    if (!db || !uid) return;
    const { photoId: _photoId, ...visitJson } = visit;
    await setDoc(doc(db, 'users', uid, 'spots', spot.id), {
      id: spot.id,
      name: spot.name,
      room: spot.room,
      createdAt: spot.createdAt,
      visitIds: spot.visitIds,
    });
    await setDoc(doc(db, 'users', uid, 'spots', spot.id, 'visits', visit.id), {
      ...visitJson,
      photoId: null, // photo stays on the device — never stored in Firestore
    });
    if (visit.report) {
      await setDoc(doc(db, 'reports', visit.id), {
        visitId: visit.id,
        spotName: spot.name,
        room: spot.room,
        createdAt: visit.createdAt,
        observation: visit.observation,
        inferenceSource: visit.inferenceSource,
        report: visit.report,
        reportSource: visit.reportSource,
        progression: visit.progression,
      });
    }
  } catch {
    // offline or unconfigured — local copy is the source of truth
  }
}

export async function upsertSpotAndVisit(spot: Spot, visit: Visit): Promise<void> {
  const spots = loadSpots();
  const visits = loadVisits();
  const si = spots.findIndex((s) => s.id === spot.id);
  if (si >= 0) spots[si] = spot;
  else spots.push(spot);
  const vi = visits.findIndex((v) => v.id === visit.id);
  if (vi >= 0) visits[vi] = visit;
  else visits.push(visit);
  saveLocal(spots, visits);
  void mirrorToFirestore(spot, visit);
}

export async function updateVisit(visit: Visit): Promise<void> {
  const visits = loadVisits();
  const vi = visits.findIndex((v) => v.id === visit.id);
  if (vi >= 0) {
    visits[vi] = visit;
    saveLocal(loadSpots(), visits);
    const spot = loadSpots().find((s) => s.id === visit.spotId);
    if (spot) void mirrorToFirestore(spot, visit);
  }
}

/** Load a shared report by visit id — Firestore first, local copy as fallback. */
export async function loadSharedReport(visitId: string): Promise<{
  spotName: string;
  room: string;
  createdAt: number;
  observation: Visit['observation'];
  inferenceSource: Visit['inferenceSource'];
  report: NonNullable<Visit['report']>;
  progression: Visit['progression'];
} | null> {
  try {
    const db = getFirebaseDb();
    if (db) {
      const snap = await getDoc(doc(db, 'reports', visitId));
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        return {
          spotName: String(d.spotName ?? 'Spot'),
          room: String(d.room ?? ''),
          createdAt: Number(d.createdAt ?? 0),
          observation: d.observation as Visit['observation'],
          inferenceSource: d.inferenceSource as Visit['inferenceSource'],
          report: d.report as NonNullable<Visit['report']>,
          progression: (d.progression ?? null) as Visit['progression'],
        };
      }
    }
  } catch {
    // fall through to local
  }
  const visit = loadVisits().find((v) => v.id === visitId);
  if (!visit || !visit.report) return null;
  const spot = loadSpots().find((s) => s.id === visit.spotId);
  return {
    spotName: spot?.name ?? 'Spot',
    room: visit.room,
    createdAt: visit.createdAt,
    observation: visit.observation,
    inferenceSource: visit.inferenceSource,
    report: visit.report,
    progression: visit.progression,
  };
}
