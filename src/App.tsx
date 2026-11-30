// Probe: Home Check — hash router, header, offline queue processing.
import { useEffect, useState } from 'react';
import CheckFlow from './components/CheckFlow';
import PrivacyScreen from './components/PrivacyScreen';
import ReportView from './components/ReportView';
import { SpotsList, SpotDetail } from './components/Spots';
import { getCloudReport, getNanoAvailability, getProgressionReport } from './lib/ai';
import { isFirebaseConfigured } from './lib/firebase';
import { loadVisits, updateVisit } from './lib/store';

type Route =
  | { name: 'home' }
  | { name: 'check'; spotId?: string }
  | { name: 'spot'; spotId: string }
  | { name: 'report'; visitId: string }
  | { name: 'privacy' };

function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/';
  if (path === '/' || path === '') return { name: 'home' };
  if (path === '/check') return { name: 'check' };
  if (path.startsWith('/check/')) return { name: 'check', spotId: path.slice(7) };
  if (path.startsWith('/spot/')) return { name: 'spot', spotId: path.slice(6) };
  if (path.startsWith('/r/')) return { name: 'report', visitId: path.slice(3) };
  if (path === '/privacy') return { name: 'privacy' };
  return { name: 'home' };
}

function navigate(hash: string) {
  window.location.hash = hash;
}

/** Process queued cloud reports when the connection returns. */
async function processQueue(setStatus: (s: string | null) => void): Promise<void> {
  if (!navigator.onLine) return;
  const queued = loadVisits().filter((v) => v.queued && v.report === null);
  if (queued.length === 0) return;
  setStatus(`Sending ${queued.length} queued report${queued.length > 1 ? 's' : ''}…`);
  for (const visit of queued) {
    try {
      const { report, source } = await getCloudReport(visit.observation, visit.context);
      let progression = visit.progression;
      const prev = loadVisits()
        .filter((v) => v.spotId === visit.spotId && v.id !== visit.id)
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      if (prev) {
        progression = (await getProgressionReport(prev.observation, visit.observation)).progression;
      }
      await updateVisit({ ...visit, report, reportSource: source, progression, queued: false });
    } catch {
      // stays queued; next online event retries
    }
  }
  setStatus(null);
}

export default function App() {
  const demoMode = !isFirebaseConfigured();
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  const [online, setOnline] = useState<boolean>(navigator.onLine);
  const [nano, setNano] = useState<string>('checking…');
  const [queueStatus, setQueueStatus] = useState<string | null>(null);

  useEffect(() => {
    const onHash = () => setRoute(parseRoute(window.location.hash));
    const onOnline = () => {
      setOnline(true);
      void processQueue(setQueueStatus);
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('hashchange', onHash);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    void getNanoAvailability().then(setNano);
    void processQueue(setQueueStatus);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-10 border-b border-stone-200 bg-[#f7f5f0]/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <a href="#/" className="text-lg font-extrabold tracking-tight">
            Probe: <span className="text-teal-700">Home Check</span>
          </a>
          <nav className="flex gap-3 text-sm font-medium">
            <a href="#/" className="text-stone-600 hover:text-stone-900">Spots</a>
            <a href="#/check" className="text-stone-600 hover:text-stone-900">Check a defect</a>
            <a href="#/privacy" className="text-stone-600 hover:text-stone-900">Privacy</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {demoMode && (
              <span className="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-1 text-xs font-semibold text-amber-900">
                Demo mode
              </span>
            )}
            <span
              className="rounded-full border px-2.5 py-1 text-xs font-semibold"
              style={online ? { background: '#dcfce7', color: '#166534', borderColor: '#86efac' } : { background: '#fee2e2', color: '#991b1b', borderColor: '#fca5a5' }}
            >
              {online ? 'Online' : 'Offline'}
            </span>
          </div>
        </div>
      </header>

      {queueStatus && (
        <p className="mx-auto mt-3 max-w-2xl rounded-lg bg-amber-50 px-4 py-2 text-center text-sm text-amber-900">
          {queueStatus}
        </p>
      )}

      <main className="pt-5">
        {route.name === 'home' && (
          <>
            <div className="mx-auto mb-5 max-w-2xl px-4">
              <h1 className="text-2xl font-extrabold leading-tight">
                Is this damp, crack or mould serious — and is it getting worse?
              </h1>
              <p className="mt-2 text-sm text-stone-600">
                Photograph it. Your device describes what it sees without the photo ever leaving it.
                The cloud tells you how serious it is, what to do, and who to call. Re-photograph
                the same spot later to see if it has changed.
              </p>
              <p className="mt-2 text-xs text-stone-500">
                On-device model on this machine: <strong>{nano}</strong>
                {nano === 'unavailable' && ' — this device cannot run Gemini Nano, so observations fall back to the cloud and the badge says so.'}
                {' '}Triage, not a survey.
              </p>
            </div>
            <SpotsList onOpen={(id) => navigate(`#/spot/${id}`)} />
          </>
        )}
        {route.name === 'check' && (
          <CheckFlow spotId={route.spotId ?? null} onDone={(id) => navigate(`#/spot/${id}`)} />
        )}
        {route.name === 'spot' && (
          <SpotDetail spotId={route.spotId} onRephoto={(id) => navigate(`#/check/${id}`)} />
        )}
        {route.name === 'report' && <ReportView visitId={route.visitId} />}
        {route.name === 'privacy' && <PrivacyScreen />}
      </main>

      <footer className="mx-auto max-w-2xl px-4 pb-8 text-center text-xs text-stone-400">
        Probe: Home Check — built for #BuildHybridAI 2026. Triage, not a survey.
      </footer>
    </div>
  );
}
