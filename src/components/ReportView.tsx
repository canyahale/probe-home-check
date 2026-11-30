// Public read-only report page (#/r/:visitId). The link carries the report
// text and observation JSON only — the photo stays on the owner's device, so
// a landlord opening this link sees the findings, never the photo.
import { useEffect, useState } from 'react';
import { DEFECT_LABELS, SEVERITY_LABELS, PROFESSION_LABELS, PROGRESSION_LABELS, type CloudReport, type InferenceSource, type Observation, type ProgressionReport } from '../lib/schema';
import { loadSharedReport } from '../lib/store';
import Badge from './Badge';

export default function ReportView({ visitId }: { visitId: string }) {
  const [data, setData] = useState<{
    spotName: string;
    room: string;
    createdAt: number;
    observation: Observation;
    inferenceSource: InferenceSource;
    report: CloudReport;
    progression: ProgressionReport | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    void loadSharedReport(visitId).then((d) => {
      if (alive) {
        setData(d);
        setLoading(false);
      }
    });
    return () => {
      alive = false;
    };
  }, [visitId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <div className="card p-6 text-center"><p>Loading report…</p></div>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="mx-auto max-w-2xl px-4 pb-16">
        <div className="card p-6 text-center">
          <p className="font-semibold">Report not found.</p>
          <p className="mt-1 text-sm text-stone-500">The link may be wrong, or the report was never published.</p>
        </div>
      </div>
    );
  }
  const { report } = data;
  const sev = SEVERITY_LABELS[report.severity];
  return (
    <div className="mx-auto max-w-2xl space-y-4 px-4 pb-16">
      <div className="card p-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-stone-400">Probe: Home Check — shared report</p>
        <h2 className="mt-1 text-xl font-bold">{data.spotName}</h2>
        <p className="text-sm text-stone-500">
          {data.room} · {new Date(data.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}
        </p>
        <div className="mt-3"><Badge source={data.inferenceSource} /></div>
        <p className="mt-3 text-sm">
          <strong>Observed:</strong> {DEFECT_LABELS[data.observation.defectType]} · {data.observation.extent} ·{' '}
          {data.observation.visibleFeatures}
        </p>
        <p className="mt-2 rounded-lg bg-stone-50 px-3 py-2 text-xs text-stone-500">
          The photo itself is held on the owner's device and is not part of this link.
          Only the structured observation and the report below were shared.
        </p>
      </div>

      {data.progression && (
        <div className="card p-5">
          <p className="font-semibold">Compared with the previous photo: {PROGRESSION_LABELS[data.progression.progression]}</p>
          <p className="mt-1 text-sm">{data.progression.whatChanged}</p>
        </div>
      )}

      <div className="card p-5">
        <p className="font-bold">{sev.label}</p>
        <p className="text-sm">{sev.detail}</p>
        <h3 className="mt-4 font-semibold">Most likely causes</h3>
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
            <h3 className="mt-4 font-semibold">Safety — read this first</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-red-900">
              {report.safetyFlags.map((f, i) => <li key={i}>{f}</li>)}
            </ul>
          </>
        )}
        <h3 className="mt-4 font-semibold">What to do</h3>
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
        <p className="mt-4 text-xs text-stone-500">
          Triage, not a survey. This is not a professional diagnosis — when in doubt, get a professional to look at it in person.
        </p>
      </div>
    </div>
  );
}
