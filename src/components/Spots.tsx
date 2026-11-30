// Spots list + spot detail (timeline). Photos are loaded from IndexedDB on
// this device only — they are never uploaded anywhere.
import { useEffect, useState } from 'react';
import {
  DEFECT_LABELS,
  PROGRESSION_LABELS,
  SEVERITY_LABELS,
  type Spot,
  type Visit,
} from '../lib/schema';
import { loadSpots, loadVisits } from '../lib/store';
import Badge from './Badge';
import { ReportCard, usePhotoUrl } from './CheckFlow';

function VisitPhoto({ photoId }: { photoId: string }) {
  const url = usePhotoUrl(photoId);
  if (!url) return <div className="flex h-40 items-center justify-center rounded-xl bg-stone-100 text-sm text-stone-400">Photo stored on this device</div>;
  return <img src={url} alt="Defect photo" className="max-h-80 w-full rounded-xl object-cover" />;
}

function fmtDate(ts: number): string {
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function SpotsList({ onOpen }: { onOpen: (spotId: string) => void }) {
  const [spots, setSpots] = useState<Spot[]>([]);
  const [visits, setVisits] = useState<Visit[]>([]);
  useEffect(() => {
    setSpots(loadSpots());
    setVisits(loadVisits());
  }, []);
  if (spots.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <div className="card p-6 text-center">
          <h2 className="text-xl font-bold">No spots yet</h2>
          <p className="mt-2 text-sm text-stone-600">
            Photograph a damp patch, crack or mould spot and this app will tell you how serious it is —
            and whether it is getting worse.
          </p>
          <a href="#/check" className="btn btn-primary mt-4 inline-flex">Check a defect</a>
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl space-y-3 px-4 pb-16">
      {spots
        .slice()
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((spot) => {
          const spotVisits = visits.filter((v) => v.spotId === spot.id).sort((a, b) => b.createdAt - a.createdAt);
          const latest = spotVisits[0];
          return (
            <button key={spot.id} onClick={() => onOpen(spot.id)} className="card block w-full p-4 text-left">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{spot.name}</p>
                  <p className="text-sm text-stone-500">
                    {spotVisits.length} {spotVisits.length === 1 ? 'photo' : 'photos'} · last {latest ? fmtDate(latest.createdAt) : '—'}
                  </p>
                </div>
                {latest?.report && <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-semibold">{SEVERITY_LABELS[latest.report.severity].label}</span>}
              </div>
              {latest?.progression && (
                <p className="mt-2 text-sm font-medium text-teal-800">
                  {PROGRESSION_LABELS[latest.progression.progression]}
                </p>
              )}
              {latest?.queued && (
                <p className="mt-2 text-sm font-medium text-amber-700">Report waiting for connection…</p>
              )}
            </button>
          );
        })}
    </div>
  );
}

export function SpotDetail({ spotId, onRephoto }: { spotId: string; onRephoto: (spotId: string) => void }) {
  const [spot, setSpot] = useState<Spot | null>(null);
  const [visits, setVisits] = useState<Visit[]>([]);
  const [shareMsg, setShareMsg] = useState<string | null>(null);
  useEffect(() => {
    setSpot(loadSpots().find((s) => s.id === spotId) ?? null);
    setVisits(loadVisits().filter((v) => v.spotId === spotId).sort((a, b) => a.createdAt - b.createdAt));
  }, [spotId]);
  if (!spot) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <div className="card p-6 text-center">
          <p className="font-semibold">Spot not found on this device.</p>
          <a href="#/" className="btn btn-secondary mt-4 inline-flex">Back to spots</a>
        </div>
      </div>
    );
  }
  const latest = visits[visits.length - 1];
  async function shareLatest() {
    if (!latest) return;
    const url = `${window.location.origin}${window.location.pathname}#/r/${latest.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareMsg('Link copied — it carries the report text only, never the photo.');
    } catch {
      setShareMsg(`Copy this link: ${url}`);
    }
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-16">
      <div className="card p-5">
        <h2 className="text-xl font-bold">{spot.name}</h2>
        <p className="text-sm text-stone-500">
          {spot.room} · first seen {fmtDate(spot.createdAt)} · {visits.length} {visits.length === 1 ? 'photo' : 'photos'}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn btn-primary" onClick={() => onRephoto(spot.id)}>Re-photograph this spot</button>
          <button className="btn btn-secondary" onClick={shareLatest} disabled={!latest?.report}>Share report link</button>
        </div>
        {shareMsg && <p className="mt-2 text-sm text-stone-600">{shareMsg}</p>}
      </div>

      {visits.map((visit, i) => (
        <div key={visit.id} className="card p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">
              Visit {i + 1} — {fmtDate(visit.createdAt)}
            </p>
            <Badge source={visit.inferenceSource} />
          </div>
          <div className="mt-3">
            <VisitPhoto photoId={visit.photoId} />
          </div>
          <p className="mt-3 text-sm">
            <strong>{DEFECT_LABELS[visit.observation.defectType]}</strong> · {visit.observation.extent} ·{' '}
            {visit.observation.visibleFeatures}
          </p>
          {visit.progression && (
            <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">
              <strong>{PROGRESSION_LABELS[visit.progression.progression]}.</strong> {visit.progression.whatChanged}
            </p>
          )}
          {visit.queued && (
            <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Report waiting for connection — it will appear here automatically when you are back online.
            </p>
          )}
          {visit.report && (
            <div className="mt-3 border-t pt-3">
              <p className="text-sm">
                <strong>{SEVERITY_LABELS[visit.report.severity].label}</strong> —{' '}
                {visit.report.causes[0]?.cause ?? ''}
              </p>
              <p className="mt-1 text-sm text-stone-600">{visit.report.plan[0] ?? ''}</p>
            </div>
          )}
        </div>
      ))}

      {latest?.report && (
        <ReportCard
          report={latest.report}
          reportSource={latest.reportSource}
          progression={latest.progression}
          onDone={() => {}}
          onAgain={() => onRephoto(spot.id)}
        />
      )}
    </div>
  );
}
