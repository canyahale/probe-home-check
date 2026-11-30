// Capture the App Check debug token: dev server with debug=true, persistent
// profile (token is stored per-profile, so reuse it), drive one observe click
// (that triggers the App Check token fetch — the token is printed locally
// before the network request, so it appears even though Chrome here has no
// external network). Prints the token; does NOT register it.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROJECT = path.join(HOME, 'workspace/probe-home-check');
const PROFILE = path.join(PROJECT, 'e2e/token-profile'); // persistent on purpose
const PORT = 9236;
const PHOTO = path.join(PROJECT, 'e2e/media-generation-live-test-damp-wall-0-cfc9df6c-615f-4db7-a92d-f6a55eb4bb56.jpg');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function getJson(url) { const res = await fetch(url); return res.json(); }

async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  const server = spawn('npm', ['run', 'dev', '--', '--port', '5173', '--host', '127.0.0.1', '--strictPort'], {
    cwd: PROJECT,
    stdio: 'ignore',
    env: { ...process.env, VITE_FIREBASE_APPCHECK_DEBUG: 'true' },
  });
  await sleep(5000);
  const chrome = execFile(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--window-size=1280,900',
    'http://127.0.0.1:5173/',
  ], () => {});
  chrome.stderr?.on('data', () => {});
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${PORT}/json/list`); break; } catch { await sleep(500); }
  }
  if (!targets) { console.log('FAIL: no DevTools'); server.kill(); process.exit(1); }
  const page = targets.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const lines = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === 'Runtime.consoleAPICalled') {
      lines.push(`[${msg.params.type}] ${msg.params.args.map((a) => a.value ?? a.description ?? '').join(' ')}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      lines.push(`[exception] ${msg.params.exceptionDetails.exception?.description || ''}`);
    }
  };
  const send = (method, params = {}) => new Promise((resolve) => {
    const mid = ++id; pending.set(mid, resolve); ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evaljs = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || 'eval error' };
    return { value: r.result?.result?.value };
  };
  const text = async () => (await evaljs(`document.body.innerText`)).value ?? '';
  await send('Runtime.enable');
  for (let i = 0; i < 60; i++) { if ((await text()).includes('Is this damp')) break; await sleep(500); }
  await evaljs(`location.hash = '#/check'`);
  await sleep(1000);
  const doc = await send('DOM.getDocument', { depth: -1 });
  const input = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
  if (input.result.nodeId) {
    await send('DOM.setFileInputFiles', { files: [PHOTO], nodeId: input.result.nodeId });
    await sleep(800);
    await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.click()`);
    console.log('observe clicked — waiting up to 90s for the token print...');
    for (let i = 0; i < 90; i++) {
      if (lines.some((l) => /AppCheck debug token/i.test(l))) break;
      await sleep(1000);
    }
  } else {
    console.log('file input NOT found');
  }
  const tokenLines = lines.filter((l) => /AppCheck debug token/i.test(l));
  console.log(tokenLines.length ? tokenLines.join('\n') : '(no AppCheck debug token line seen)');
  console.log('--- console lines total:', lines.length);
  ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}
main().catch((e) => { console.error('TOKEN CAPTURE ERROR', e); process.exit(1); });
