// The inference-source badge. It shows the REAL source read from the model
// response (or Demo when no AI is configured). It is never faked: if Nano is
// absent the badge says Cloud, and if nothing is configured it says Demo.
import { INFERENCE_SOURCE_LABELS, type InferenceSource } from '../lib/schema';

const STYLES: Record<InferenceSource, string> = {
  on_device: 'background:#dcfce7;color:#166534;border-color:#86efac',
  in_cloud: 'background:#dbeafe;color:#1e40af;border-color:#93c5fd',
  demo: 'background:#fef3c7;color:#92400e;border-color:#fcd34d',
};

export default function Badge({ source, extra }: { source: InferenceSource; extra?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
      style={{ ...parseStyle(STYLES[source]) }}
      title={
        source === 'on_device'
          ? 'This observation ran on the device. The photo never left it.'
          : source === 'in_cloud'
            ? 'This ran in the cloud. Only the structured observation JSON was sent — never the photo.'
            : 'Simulated locally for development. No AI ran.'
      }
    >
      <span aria-hidden="true">{source === 'on_device' ? '●' : source === 'in_cloud' ? '☁' : '◆'}</span>
      {INFERENCE_SOURCE_LABELS[source]}
      {extra ? ` · ${extra}` : ''}
    </span>
  );
}

function parseStyle(s: string): React.CSSProperties {
  const out: Record<string, string> = {};
  for (const part of s.split(';')) {
    const [k, v] = part.split(':');
    if (k && v) out[k.trim()] = v.trim();
  }
  return out as React.CSSProperties;
}
