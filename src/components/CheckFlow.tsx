// The check flow: capture -> on-device observation -> cloud triage report ->
// save as a spot visit. Demo mode (no Firebase config) runs the whole flow
// with simulated AI, every result badged Demo.
import { useEffect, useRef, useState } from 'react';
import { getCloudReport, getProgressionReport, observePhoto } from '../lib/ai';
import { isFirebaseConfigured } from '../lib/firebase';
import {
  DEFECT_LABELS,
  DEFECT_TYPES,
  PHOTO_QUALITY_LABELS,
  ROOMS,
  SEVERITY_LABELS,
  PROFESSION_LABELS,
  type CloudReport,
  type DefectType,
  type InferenceSource,
  type Observation,
  type ProgressionReport,
  type Spot,
  type Visit,
} from '../lib/schema';
import { loadSpots, loadVisits, photoUrl, savePhoto, upsertSpotAndVisit } from '../lib/store';
import Badge from './Badge';

type Phase = 'capture' | 'observing' | 'observed' | 'reporting' | 'reported' | 'error';

export default function CheckFlow({
  spotId,
  onDone,
}: {
  spotId?: string | null;
  onDone: (spotId: string) => void;
}) {
  const demoMode = !isFirebaseConfigured();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [room, setRoom] = useState<string>('Living room');
  const [context, setContext] = useState('');
  const [demoDefectType, setDemoDefectType] = useState<DefectType>('damp');
  const [phase, setPhase] = useState<Phase>('capture');
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [obsSource, setObsSource] = useState<InferenceSource>('demo');
  const [fellBack, setFellBack] = useState(false);
  const [report, setReport] = useState<CloudReport | null>(null);
  const [reportSource, setReportSource] = useState<InferenceSource | null>(null);
  const [progression, setProgression] = useState<ProgressionReport | null>(null);
  const [queued, setQueued] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedSpotId, setSavedSpotId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const existingSpot = spotId ? loadSpots().find((s) => s.id === spotId) ?? null : null;

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function onFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    if (!f) return;
    if (f.type !== 'image/jpeg' && f.type !== 'image/png') {
      setError('Please use a JPEG or PNG photo — those are the only types the on-device model accepts.');
      setPhase('error');
      return;
    }
    setError(null);
    setFile(f);
  }

  async function onObserve() {
    if (!file) return;
    setError(null);
    setPhase('observing');
    setDownloadProgress(null);
    try {
      const result = await observePhoto(file, context, {
        demoDefectType,
        onDownloadProgress: (v) => setDownloadProgress(v),
      });
      setObservation(result.observation);
      setObsSource(result.source);
      setFellBack(result.fellBack);
      setPhase('observed');
    } catch (e) {
      if (!navigator.onLine) {
        setError(
          'You are offline, and this device cannot run the observation on-device — the model is not available here. Reconnect and try again, or use a device with Gemini Nano.',
        );
      } else {
        setError(e instanceof Error ? `Observation failed: ${e.message}` : 'Observation failed. Try a clearer photo.');
      }
      setPhase('error');
    }
  }

  async function onGetReport() {
    if (!file || !observation) return;
    setError(null);
    setPhase('reporting');
    const photoId = await savePhoto(file);
    const now = Date.now();
    const visitId = crypto.randomUUID();

    const buildSpot = (): Spot => {
      if (existingSpot) {
        return { ...existingSpot, visitIds: [...existingSpot.visitIds, visitId] };
      }
      return {
        id: crypto.randomUUID(),
        name: `${DEFECT_LABELS[observation.defectType]} — ${room}`,
        room,
        createdAt: now,
        visitIds: [visitId],
      };
    };

    // Offline: queue the cloud report. The observation already happened
    // on-device, so nothing is lost — the report arrives on reconnect.
    if (!navigator.onLine && !demoMode) {
      const spot = buildSpot();
      const visit: Visit = {
        id: visitId,
        spotId: spot.id,
        createdAt: now,
        room,
        context: context.trim(),
        photoId,
        photoMime: file.type || 'image/jpeg',
        observation,
        inferenceSource: obsSource,
        report: null,
        reportSource: null,
        progression: null,
        queued: true,
      };
      await upsertSpotAndVisit(spot, visit);
      setQueued(true);
      setSavedSpotId(spot.id);
      setPhase('reported');
      return;
    }

    try {
      const { report: rep, source } = await getCloudReport(observation, context);
      let prog: ProgressionReport | null = null;
      if (existingSpot) {
        const visits = loadVisits().filter((v) => v.spotId === existingSpot.id);
        const prev = visits.sort((a, b) => b.createdAt - a.createdAt)[0];
        if (prev) {
          prog = (await getProgressionReport(prev.observation, observation)).progression;
        }
      }
      setReport(rep);
      setReportSource(source);
      setProgression(prog);
      const spot = buildSpot();
      const visit: Visit = {
        id: visitId,
        spotId: spot.id,
        createdAt: now,
        room,
        context: context.trim(),
        photoId,
        photoMime: file.type || 'image/jpeg',
        observation,
        inferenceSource: obsSource,
        report: rep,
        reportSource: source,
        progression: prog,
        queued: false,
      };
      setSaving(true);
      await upsertSpotAndVisit(spot, visit);
      setSaving(false);
      setSavedSpotId(spot.id);
      setPhase('reported');
    } catch (e) {
      setError(e instanceof Error ? `Report failed: ${e.message}` : 'Report failed. Check your connection and try again.');
      setPhase('error');
    }
  }

  function reset() {
    setFile(null);
    setContext('');
    setObservation(null);
    setReport(null);
    setProgression(null);
    setQueued(false);
    setError(null);
    setSavedSpotId(null);
    setPhase('capture');
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pb-16">
      {existingSpot && (
        <p className="mb-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-900">
          Re-photographing spot: <strong>{existingSpot.name}</strong>. The new photo is
          compared with the last one to say whether it is better, stable or worse.
        </p>
      )}

      {phase === 'capture' && (
        <div className="card p-5">
          <h2 className="text-xl font-bold">Photograph the defect</h2>
          <p className="mt-1 text-sm text-stone-500">
            Take a photo or choose one from your gallery — one photo of one defect: damp, mould, a crack, peeling paint, a water stain or a leak mark.
          </p>

          <div className="mt-4">
            <label className="label" htmlFor="photo">Photo (JPEG or PNG)</label>
            <input
              id="photo"
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png"
              className="input"
              onChange={onFileChange}
            />
            {preview && (
              <img src={preview} alt="Defect preview" className="mt-3 max-h-72 w-full rounded-xl object-cover" />
            )}
          </div>

          <div className="mt-4">
            <label className="label" htmlFor="room">Room</label>
            <select id="room" className="input" value={room} onChange={(e) => setRoom(e.target.value)}>
              {ROOMS.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>

          <div className="mt-4">
            <label className="label" htmlFor="context">Anything to add? (optional)</label>
            <input
              id="context"
              className="input"
              placeholder="e.g. after heavy rain, noticed 2 weeks ago"
              value={context}
              maxLength={200}
              onChange={(e) => setContext(e.target.value)}
            />
          </div>

          {demoMode && (
            <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-semibold text-amber-900">Demo mode — no AI is configured yet</p>
              <p className="mt-1 text-sm text-amber-800">
                The simulation cannot see your photo, so tell it what you photographed.
                Everything will be badged <strong>Demo</strong>.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {DEFECT_TYPES.map((t) => (
                  <button
                    key={t}
                    type="button"
                    className="chip"
                    aria-pressed={demoDefectType === t}
                    onClick={() => setDemoDefectType(t)}
                  >
                    {DEFECT_LABELS[t]}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button className="btn btn-primary mt-5 w-full" disabled={!file} onClick={onObserve}>
            Describe what it sees — on this device
          </button>
          <p className="mt-2 text-center text-xs text-stone-500">
            The photo is analysed on this device first. It never leaves the device for this step.
          </p>
        </div>
      )}

      {phase === 'observing' && (
        <div className="card p-5 text-center">
          <p className="text-lg font-semibold">Reading the photo on this device…</p>
          {downloadProgress !== null && downloadProgress < 1 && (
            <p className="mt-2 text-sm text-stone-500">
              Downloading the on-device model: {Math.round(downloadProgress * 100)}% — first run only, about 4 GB.
            </p>
          )}
          {preview && <img src={preview} alt="Defect" className="mx-auto mt-4 max-h-72 rounded-xl object-cover" />}
        </div>
      )}

      {(phase === 'observed' || phase === 'reporting') && observation && (
        <div className="space-y-4">
          <div className="card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xl font-bold">What the device sees</h2>
              <Badge source={obsSource} />
            </div>
            {fellBack && (
              <p className="mt-2 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-900">
                The on-device model could not run this photo, so the observation fell back to the cloud.
                The photo was sent for this step only — the badge says so.
              </p>
            )}
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Defect</dt><dd className="font-semibold">{DEFECT_LABELS[observation.defectType]}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Where in the photo</dt><dd className="font-medium">{observation.locationInFrame}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Extent</dt><dd className="font-medium capitalize">{observation.extent}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Colours / pattern</dt><dd className="font-medium">{observation.coloursAndPattern}</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Confidence</dt><dd className="font-medium">{Math.round(observation.confidence * 100)}%</dd></div>
              <div className="flex justify-between gap-4"><dt className="text-stone-500">Photo quality</dt><dd className="font-medium">{PHOTO_QUALITY_LABELS[observation.photoQuality]}</dd></div>
            </dl>
            <p className="mt-3 text-sm text-stone-600">{observation.visibleFeatures}</p>
            {observation.confidence < 0.5 && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Low confidence — the device is not sure what this is. Retake the photo closer and in
                better light, or get a professional to look at it instead of trusting this read.
              </p>
            )}
            {observation.photoQuality !== 'good' && (
              <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                Photo quality: {PHOTO_QUALITY_LABELS[observation.photoQuality]}. A retake will give a better read.
              </p>
            )}
            <div className="mt-5 flex gap-2">
              <button className="btn btn-secondary flex-1" onClick={reset}>Retake photo</button>
              <button className="btn btn-primary flex-1" disabled={phase === 'reporting'} onClick={onGetReport}>
                {phase === 'reporting' ? 'Getting the report…' : 'Get the triage report'}
              </button>
            </div>
            <p className="mt-2 text-center text-xs text-stone-500">
              The report step sends only the structured observation above — never the photo.
            </p>
          </div>
        </div>
      )}

      {phase === 'reported' && (
        <div className="space-y-4">
          {queued ? (
            <div className="card p-5">
              <h2 className="text-xl font-bold">Report queued — waiting for connection</h2>
              <p className="mt-2 text-sm text-stone-600">
                You are offline, so the cloud report is queued. It will be generated automatically
                when the connection returns. The observation is saved on this device already.
              </p>
              <button className="btn btn-primary mt-4 w-full" onClick={() => savedSpotId && onDone(savedSpotId)}>
                View spot
              </button>
            </div>
          ) : (
            report && (
              <ReportCard
                report={report}
                reportSource={reportSource}
                progression={progression}
                onDone={() => savedSpotId && onDone(savedSpotId)}
                onAgain={reset}
              />
            )
          )}
        </div>
      )}

      {phase === 'error' && error && (
        <div className="card p-5">
          <h2 className="text-xl font-bold text-red-800">Something went wrong</h2>
          <p className="mt-2 text-sm text-stone-700">{error}</p>
          <div className="mt-4 flex gap-2">
            <button className="btn btn-secondary flex-1" onClick={reset}>Start over</button>
            {observation && (
              <button className="btn btn-primary flex-1" onClick={() => setPhase('observed')}>Back to observation</button>
            )}
          </div>
        </div>
      )}
      {saving && <p className="mt-3 text-center text-sm text-stone-500">Saving…</p>}
    </div>
  );
}

export function ReportCard({
  report,
  reportSource,
  progression,
  onDone,
  onAgain,
}: {
  report: CloudReport;
  reportSource: InferenceSource | null;
  progression: ProgressionReport | null;
  onDone: () => void;
  onAgain: () => void;
}) {
  const sev = SEVERITY_LABELS[report.severity];
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">Triage report</h2>
        {reportSource && <Badge source={reportSource} />}
      </div>

      {progression && (
        <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3">
          <p className="font-semibold text-teal-900">
            Compared with the last photo: {progression.progression === 'better' ? 'Better' : progression.progression === 'worse' ? 'Worse' : 'Stable'}
          </p>
          <p className="mt-1 text-sm text-teal-800">{progression.whatChanged}</p>
          <p className="mt-1 text-sm text-teal-800">{progression.advice}</p>
        </div>
      )}

      <div className="mt-4 rounded-xl border px-4 py-3" style={{ borderColor: report.severity === 'urgent' ? '#fca5a5' : report.severity === 'act_soon' ? '#fcd34d' : '#a7f3d0', background: report.severity === 'urgent' ? '#fef2f2' : report.severity === 'act_soon' ? '#fffbeb' : '#ecfdf5' }}>
        <p className="font-bold">{sev.label}</p>
        <p className="text-sm">{sev.detail}</p>
      </div>

      <h3 className="mt-5 font-semibold">Most likely causes</h3>
      <ol className="mt-2 space-y-2">
        {report.causes.map((c, i) => (
          <li key={i} className="rounded-lg bg-stone-50 p-3 text-sm">
            <p className="font-semibold">{i + 1}. {c.cause} <span className="font-normal text-stone-500">({Math.round(c.confidence * 100)}%)</span></p>
            <p className="text-stone-600">{c.whyItFits}</p>
          </li>
        ))}
      </ol>

      {report.safetyFlags.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">Safety — read this first</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-900">
            {report.safetyFlags.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </>
      )}

      <h3 className="mt-5 font-semibold">What to do</h3>
      <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm">
        {report.plan.map((p, i) => <li key={i}>{p}</li>)}
      </ol>

      <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
        <div className="rounded-lg bg-stone-50 p-3">
          <p className="text-stone-500">Who to call</p>
          <p className="font-semibold">{PROFESSION_LABELS[report.whoToCall]}</p>
        </div>
        <div className="rounded-lg bg-stone-50 p-3">
          <p className="text-stone-500">Cost band</p>
          <p className="font-semibold">{report.costBand}</p>
        </div>
      </div>

      {report.whatNotToDo.length > 0 && (
        <>
          <h3 className="mt-5 font-semibold">What NOT to do</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
            {report.whatNotToDo.map((w, i) => <li key={i}>{w}</li>)}
          </ul>
        </>
      )}

      {report.followUpQuestions.length > 0 && (
        <div className="mt-4 rounded-lg bg-stone-50 p-3 text-sm">
          <p className="font-semibold">To narrow it down</p>
          <ul className="mt-1 list-disc pl-5">
            {report.followUpQuestions.map((q, i) => <li key={i}>{q}</li>)}
          </ul>
        </div>
      )}

      <p className="mt-4 text-xs text-stone-500">
        Triage, not a survey. This is not a professional diagnosis — when in doubt, get a professional to look at it in person.
      </p>

      <div className="mt-5 flex gap-2">
        <button className="btn btn-secondary flex-1" onClick={onAgain}>Check another defect</button>
        <button className="btn btn-primary flex-1" onClick={onDone}>View spot</button>
      </div>
    </div>
  );
}

export function usePhotoUrl(photoId: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photoId) {
      setUrl(null);
      return;
    }
    let alive = true;
    let objectUrl: string | null = null;
    void photoUrl(photoId).then((u) => {
      if (alive) {
        objectUrl = u;
        setUrl(u);
      }
    });
    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [photoId]);
  return url;
}
