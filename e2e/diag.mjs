// Diagnostic: can headless Chrome on this VM reach Firebase at all, and what
// exactly fails during the live observe call? Prints connectivity probes,
// loadingFailed events, ALL console lines, and the page text after observe.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROJECT = path.join(HOME, 'workspace/probe-home-check');
const PROFILE = path.join(PROJECT, 'e2e/diag-profile');
const PORT = 9227;
const DEV_PORT = 5173;
const PHOTO = path.join(PROJECT, 'e2e/media-generation-live-test-damp-wall-0-cfc9df6c-615f-4db7-a92d-f6a55eb4bb56.jpg');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function getJson(url) { const res = await fetch(url); return res.json(); }

async function main() {
  fs.rmSync(PROFILE, { recursive: true, force: true });
  fs.mkdirSync(PROFILE, { recursive: true });

  const server = spawn('npm', ['run', 'dev', '--', '--port', String(DEV_PORT), '--host', '127.0.0.1', '--strictPort'], {
    cwd: PROJECT,
    stdio: 'ignore',
    env: { ...process.env, VITE_FIREBASE_APPCHECK_DEBUG: 'false' },
  });
  await sleep(5000);

  const proxy = process.env.https_proxy || process.env.HTTPS_PROXY || '';
  console.log('proxy env present:', !!proxy);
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
  const consoleLines = [];
  const failedReqs = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === 'Runtime.consoleAPICalled') {
      consoleLines.push(`[${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      consoleLines.push(`[exception] ${msg.params.exceptionDetails.exception?.description || ''}`);
    } else if (msg.method === 'Network.loadingFailed') {
      failedReqs.push(`${msg.params.errorText} ${msg.params.type}`);
    } else if (msg.method === 'Network.responseReceived') {
      const u = msg.params.response.url;
      if (!u.startsWith('http://127.0.0.1')) consoleLines.push(`[net ${msg.params.response.status}] ${u.slice(0, 150)}`);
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
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.enable');

  // wait for app
  for (let i = 0; i < 60; i++) { if ((await text()).includes('Is this damp')) break; await sleep(500); }
  await sleep(3000);

  // --- connectivity probes from inside the page ---
  console.log('--- connectivity probes (from inside headless Chrome) ---');
  for (const url of [
    'https://www.google.com/recaptcha/enterprise.js',
    'https://firestore.googleapis.com/v1/projects/probe-home-check-3e84d/databases/(default)/documents',
    'https://identitytoolkit.googleapis.com/v1/accounts:signUp',
    'https://firebasevertexai.googleapis.com/v1beta/projects/probe-home-check-3e84d/locations/us-central1/publishers/google/models',
  ]) {
    const r = await evaljs(`(async () => { try { const res = await fetch(${JSON.stringify(url)}, { method: 'GET', mode: 'cors' }); return 'HTTP ' + res.status; } catch (e) { return 'FETCH THREW: ' + (e && e.message ? e.message : String(e)); } })()`);
    console.log(url.split('/')[2], '->', r.value ?? r.error);
  }
  console.log('navigator.onLine:', (await evaljs(`navigator.onLine`)).value);

  // --- drive one observe and dump what happens ---
  await evaljs(`location.hash = '#/check'`);
  await sleep(1000);
  const doc = await send('DOM.getDocument', { depth: -1 });
  const input = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
  if (input.result.nodeId) {
    await send('DOM.setFileInputFiles', { files: [PHOTO], nodeId: input.result.nodeId });
    await sleep(800);
    await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.click()`);
    console.log('--- observe clicked, waiting 120s for outcome ---');
    for (let i = 0; i < 120; i++) {
      const t = await text();
      if (t.includes('What the device sees') || t.includes('Something went wrong')) break;
      await sleep(1000);
    }
    const t = await text();
    console.log('--- page text after observe attempt ---');
    console.log(t.slice(0, 2000));
  } else {
    console.log('file input NOT found');
  }

  console.log('--- failed network requests ---');
  console.log(failedReqs.length ? failedReqs.slice(0, 20).join('\n') : '(none)');
  console.log('--- console lines (all) ---');
  console.log(consoleLines.slice(0, 60).join('\n') || '(none)');

  ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}
main().catch((e) => { console.error('DIAG ERROR', e); process.exit(1); });
