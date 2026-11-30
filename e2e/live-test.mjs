// LIVE E2E test: vite dev server (.env loaded) + headless Chrome via CDP.
// Runs the full flow against REAL Firebase: anonymous auth, cloud observation
// (Nano is unavailable on this VM, so the badge should honestly say Cloud),
// cloud triage report, Firestore mirror, share-link public doc.
// Usage:
//   LIVE_DEBUG=false node e2e/live-test.mjs   # Enterprise App Check provider
//   LIVE_DEBUG=true  node e2e/live-test.mjs   # debug provider — captures the
//                                              # App Check debug token from console
// The script never registers the token; it prints it for the parent to register.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROJECT = path.join(HOME, 'workspace/probe-home-check');
const PROFILE = path.join(PROJECT, 'e2e/live-profile');
const PORT = 9226;
const DEV_PORT = 5173;
const DEBUG = process.env.LIVE_DEBUG === 'true';
const PHOTO = path.join(PROJECT, 'e2e/media-generation-live-test-damp-wall-0-cfc9df6c-615f-4db7-a92d-f6a55eb4bb56.jpg');
const API_KEY = fs.readFileSync(path.join(PROJECT, '.env'), 'utf8')
  .match(/^VITE_FIREBASE_API_KEY=(.+)$/m)?.[1]?.trim() ?? '';
// NOTE: never hardcode the key here. GitHub secret scanning flags the key
// pattern even though this Firebase web key is public by design (it ships in
// the site's public bundle); the key lives in .env, which is gitignored.
const PROJECT_ID = 'probe-home-check-3e84d';

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function getJson(url) { const res = await fetch(url); return res.json(); }

const failures = [];
const consoleErrors = [];
const consoleLines = [];
const netCalls = []; // {url, status} for Firebase hosts
let debugToken = null;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures.push(name);
}

async function main() {
  if (!fs.existsSync(PHOTO)) { console.log('FAIL: live test photo missing:', PHOTO); process.exit(1); }
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });

  console.log(`LIVE test — App Check debug provider: ${DEBUG ? 'ON (capturing token)' : 'OFF (Enterprise provider)'}`);

  const server = spawn('npm', ['run', 'dev', '--', '--port', String(DEV_PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: PROJECT,
    stdio: 'ignore',
    env: { ...process.env, VITE_FIREBASE_APPCHECK_DEBUG: DEBUG ? 'true' : 'false' },
  });
  await sleep(5000);

  const proxy = process.env.https_proxy || process.env.HTTPS_PROXY || '';
  const chromeArgs = [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1280,900',
    '--proxy-bypass-list=localhost,127.0.0.1',
  ];
  if (proxy) chromeArgs.push(`--proxy-server=${proxy}`);
  chromeArgs.push(`http://127.0.0.1:${DEV_PORT}/`);
  const chrome = execFile(CHROME, chromeArgs, () => {});
  chrome.stderr?.on('data', () => {});

  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${PORT}/json/list`); break; } catch { await sleep(500); }
  }
  if (!targets) { console.log('FAIL: DevTools endpoint never came up'); server.kill(); process.exit(1); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(msg.params.exceptionDetails.exception?.description || 'page exception');
    } else if (msg.method === 'Runtime.consoleAPICalled') {
      const text = msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ');
      consoleLines.push(`[${msg.params.type}] ${text}`);
      if (msg.params.type === 'error') consoleErrors.push(text);
      const m = text.match(/AppCheck debug token:\s*["']?([A-Za-z0-9_-]{20,})/);
      if (m) debugToken = m[1];
    } else if (msg.method === 'Network.responseReceived') {
      const url = msg.params.response.url;
      if (/firestore\.googleapis\.com|firebasevertexai\.googleapis\.com|identitytoolkit\.googleapis\.com|google\.com\/recaptcha/.test(url)) {
        netCalls.push(`${msg.params.response.status} ${url.slice(0, 160)}`);
      }
    }
  };
  function send(method, params = {}) {
    return new Promise((resolve) => {
      const mid = ++id;
      pending.set(mid, resolve);
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  }
  async function evaljs(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || 'eval error' };
    return { value: r.result?.result?.value };
  }
  async function text() {
    return (await evaljs(`document.body.innerText`)).value ?? '';
  }
  async function waitFor(substr, timeoutMs = 150000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if ((await text()).includes(substr)) return true;
      await sleep(1000);
    }
    return false;
  }
  await send('Runtime.enable');
  await send('Network.enable');
  await waitFor('Is this damp', 60000);
  await sleep(3000); // let auth + App Check settle

  // --- Home (live mode, not Demo) ---
  let t = await text();
  check('home: hero renders', t.includes('Is this damp, crack or mould serious'));
  check('home: NOT demo mode', !t.includes('Demo mode'));
  check('home: nano status shown', t.includes('On-device model on this machine'));
  const authUser = await evaljs(`Object.keys(localStorage).filter(k => k.startsWith('firebase:authUser')).length`);
  check('auth: anonymous user persisted locally', authUser.value >= 1, `keys=${authUser.value}`);

  // --- Check flow ---
  await evaljs(`location.hash = '#/check'`);
  await sleep(1000);
  t = await text();
  check('check: capture screen', t.includes('Photograph the defect'));
  check('check: no demo picker', !t.includes('Demo mode — no AI is configured yet'));

  const doc = await send('DOM.getDocument', { depth: -1 });
  const input = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
  if (!input.result.nodeId) {
    check('check: file input found', false);
  } else {
    await send('DOM.setFileInputFiles', { files: [PHOTO], nodeId: input.result.nodeId });
    await sleep(800);
    check('check: observe button enabled after file', (await evaljs(`![...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.disabled`)).value === true);
  }

  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.click()`);
  const obsOk = await waitFor('What the device sees', 180000);
  check('observe: observation appears (live model)', obsOk);
  t = await text();
  const badgeCloud = t.includes('Cloud · Gemini');
  const badgeDevice = t.includes('On-device · Gemini Nano');
  const badgeDemo = t.includes('Demo — simulated');
  check('observe: badge is Cloud (Nano unavailable on this VM)', badgeCloud && !badgeDemo, `cloud=${badgeCloud} device=${badgeDevice} demo=${badgeDemo}`);
  const defect = ['Damp', 'Mould', 'Water stain', 'Crack', 'Peeling paint', 'Leak mark'].find((d) => t.includes(d));
  check('observe: defect type identified', !!defect, defect || 'none shown');

  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Get the triage report'))?.click()`);
  const repOk = await waitFor('Triage report', 180000);
  check('report: triage report appears (live cloud)', repOk);
  {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result?.data) fs.writeFileSync(path.join(PROJECT, 'e2e/live-report-screen.png'), Buffer.from(shot.result.data, 'base64'));
  }
  t = await text();
  check('report: severity shown', t.includes('Act soon') || t.includes('Low — monitor') || t.includes('Urgent'));
  check('report: causes shown', t.includes('Most likely causes'));
  check('report: safety shown', t.includes('Safety — read this first'));
  check('report: who to call shown', t.includes('Who to call'));

  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('View spot'))?.click()`);
  check('spot: detail renders', await waitFor('Re-photograph this spot'));
  t = await text();
  check('spot: visit listed', t.includes('Visit 1'));

  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Share report link'))?.click()`);
  await sleep(1500);
  t = await text();
  check('share: link feedback shown', t.includes('Link copied') || t.includes('Copy this link'));

  // visit id + Firestore REST check of the public report doc
  const visitId = (await evaljs(`(JSON.parse(localStorage.getItem('phc:visits') || '[]')[0] || {}).id || ''`)).value;
  check('share: visit id in local storage', !!visitId, visitId || 'none');
  if (visitId) {
    await sleep(3000); // let the Firestore mirror land
    try {
      const res = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT_ID}/databases/(default)/documents/reports/${visitId}?key=${API_KEY}`);
      const body = await res.json();
      const hasReport = res.status === 200 && !!body.fields?.report;
      check('firestore: public report doc exists via REST', hasReport, `HTTP ${res.status}`);
      if (hasReport) {
        const obs = body.fields?.observation?.mapValue?.fields;
        console.log(`  report doc: defectType=${obs?.defectType?.stringValue} source=${body.fields?.inferenceSource?.stringValue} severity=${body.fields?.report?.mapValue?.fields?.severity?.stringValue}`);
      }
    } catch (e) {
      check('firestore: public report doc exists via REST', false, String(e));
    }
  }

  console.log('--- Firebase network calls seen:');
  console.log(netCalls.length ? netCalls.slice(0, 25).join('\n') : '(none captured)');
  console.log('--- console errors:', consoleErrors.length ? JSON.stringify(consoleErrors.slice(0, 5), null, 2) : 'none');
  check('no page console errors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));
  if (debugToken) {
    console.log(`\nAPPCHECK_DEBUG_TOKEN=${debugToken}`);
    fs.writeFileSync(path.join(PROJECT, 'e2e/live-debug-token.txt'), debugToken + '\n');
  } else {
    console.log('\n(no AppCheck debug token seen in console)');
  }

  ws.close();
  chrome.kill();
  server.kill();
  console.log(failures.length === 0 ? '\nALL LIVE CHECKS PASSED' : `\n${failures.length} FAILURES: ${failures.join(', ')}`);
  process.exit(failures.length === 0 ? 0 : 1);
}
main().catch((e) => { console.error('LIVE E2E ERROR', e); process.exit(1); });
