// E2E test: serve dist/, drive headless Chrome via CDP, run the full Demo-mode
// flow: home -> check -> observe (Demo) -> report (Demo) -> spot detail ->
// share link -> privacy page. Fails loudly on console errors or missing UI.
// Usage: node e2e/test.mjs
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROJECT = path.join(HOME, 'workspace/probe-home-check');
const PROFILE = path.join(PROJECT, 'e2e/chrome-profile');
const PORT = 9225;
const HTTP_PORT = 8903;

// 1x1 white JPEG (valid file; Demo mode does not read pixels)
const JPEG_B64 =
  '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////2wBDAf//////////////////////////////////////////////////////////////////////////////////////wAARCAABAAEDASIAAhEBAxEB/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/xAAUAQEAAAAAAAAAAAAAAAAAAAAA/8QAFBEBAAAAAAAAAAAAAAAAAAAAAP/aAAwDAQACEQMRAD8AvwH/2Q==';
const IMG_PATH = path.join(PROJECT, 'e2e/test-photo.jpg');

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function getJson(url) { const res = await fetch(url); return res.json(); }

const failures = [];
const consoleErrors = [];
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? ' — ' + extra : ''}`);
  if (!cond) failures.push(name);
}

async function main() {
  fs.mkdirSync(path.dirname(IMG_PATH), { recursive: true });
  fs.writeFileSync(IMG_PATH, Buffer.from(JPEG_B64, 'base64'));
  fs.rmSync(PROFILE, { recursive: true, force: true }); // fresh profile: no leftover localStorage
  fs.mkdirSync(PROFILE, { recursive: true });

  const server = spawn('python3', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], {
    cwd: path.join(PROJECT, 'dist'),
    stdio: 'ignore',
  });
  await sleep(800);

  const chrome = execFile(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${PROFILE}`,
      '--no-first-run',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--window-size=1280,900',
      `http://127.0.0.1:${HTTP_PORT}/`,
    ],
    () => {},
  );
  chrome.stderr?.on('data', () => {});

  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${PORT}/json/list`); break; } catch { await sleep(500); }
  }
  if (!targets) { console.log('FAIL: DevTools endpoint never came up'); process.exit(1); }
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
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(JSON.stringify(msg.params.args.map((a) => a.value ?? a.description ?? '')));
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
  async function waitFor(substr, timeoutMs = 15000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if ((await text()).includes(substr)) return true;
      await sleep(300);
    }
    return false;
  }
  await send('Runtime.enable');
  await waitFor('Is this damp', 30000);
  await sleep(500);

  // --- Home ---
  let t = await text();
  check('home: hero renders', t.includes('Is this damp, crack or mould serious'));
  check('home: demo mode badge', t.includes('Demo mode'));
  check('home: no spots yet', t.includes('No spots yet'));
  check('home: nano status shown', t.includes('On-device model on this machine'));

  // --- Check flow ---
  await evaljs(`location.hash = '#/check'`);
  await sleep(800);
  t = await text();
  check('check: capture screen', t.includes('Photograph the defect'));
  check('check: demo picker shown', t.includes('Demo mode — no AI is configured yet'));

  // attach the test photo via CDP
  const doc = await send('DOM.getDocument', { depth: -1 });
  const input = await send('DOM.querySelector', { nodeId: doc.result.root.nodeId, selector: 'input[type=file]' });
  if (!input.result.nodeId) {
    check('check: file input found', false);
  } else {
    await send('DOM.setFileInputFiles', { files: [IMG_PATH], nodeId: input.result.nodeId });
    await sleep(500);
    check('check: observe button enabled after file', (await evaljs(`![...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.disabled`)).value === true);
  }

  // click observe
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Describe what it sees'))?.click()`);
  check('observe: observation appears', await waitFor('What the device sees'));
  t = await text();
  check('observe: Demo badge on observation', t.includes('Demo — simulated'));
  check('observe: defect shown', t.includes('Damp'));

  // get report
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Get the triage report'))?.click()`);
  check('report: triage report appears', await waitFor('Triage report'));
  {
    const shot = await send('Page.captureScreenshot', { format: 'png' });
    if (shot.result?.data) fs.writeFileSync(path.join(PROJECT, 'e2e/report-screen.png'), Buffer.from(shot.result.data, 'base64'));
  }
  t = await text();
  check('report: severity shown', t.includes('Act soon') || t.includes('Low — monitor') || t.includes('Urgent'));
  check('report: causes shown', t.includes('Most likely causes'));
  check('report: safety shown', t.includes('Safety — read this first'));
  check('report: who to call shown', t.includes('Who to call'));

  // view spot
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('View spot'))?.click()`);
  check('spot: detail renders', await waitFor('Re-photograph this spot'));
  t = await text();
  check('spot: visit listed', t.includes('Visit 1'));

  // share link
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Share report link'))?.click()`);
  await sleep(500);
  t = await text();
  check('share: link feedback shown', t.includes('Link copied') || t.includes('Copy this link'));

  // open the share link directly (same browser, same profile -> local fallback works)
  const shareHash = await evaljs(`(async () => {
    const visits = JSON.parse(localStorage.getItem('phc:visits') || '[]');
    return visits.length ? '#/r/' + visits[0].id : '';
  })()`);
  check('share: visit stored locally', !!shareHash.value);
  if (shareHash.value) {
    await evaljs(`location.hash = ${JSON.stringify(shareHash.value)}`);
    check('share: public report page renders', await waitFor('SHARED REPORT'));
    t = await text();
    check('share: photo-not-shared note shown', t.includes('photo itself is held on the owner'));
  }

  // privacy page
  await evaljs(`location.hash = '#/privacy'`);
  await sleep(800);
  t = await text();
  check('privacy: screen renders', t.includes('What leaves this device'));
  check('privacy: photo never leaves', t.includes('never uploaded to a server'));

  // re-photo flow (spot history): go to spot, click re-photograph
  await evaljs(`location.hash = '#/'`);
  await sleep(800);
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.className.includes('card'))?.click()`);
  await sleep(800);
  await evaljs(`[...document.querySelectorAll('button')].find(b => b.textContent.includes('Re-photograph this spot'))?.click()`);
  await sleep(800);
  t = await text();
  check('rephoto: re-photo banner shown', t.includes('Re-photographing spot'));

  // screenshot for the record
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  if (shot.result?.data) {
    fs.writeFileSync(path.join(PROJECT, 'e2e/last-screen.png'), Buffer.from(shot.result.data, 'base64'));
    console.log('screenshot saved: e2e/last-screen.png');
  }

  console.log('--- console errors:', consoleErrors.length ? JSON.stringify(consoleErrors, null, 2) : 'none');
  check('no page console errors', consoleErrors.length === 0, consoleErrors.join(' | ').slice(0, 300));

  ws.close();
  chrome.kill();
  server.kill();
  console.log(failures.length === 0 ? '\nALL E2E CHECKS PASSED' : `\n${failures.length} FAILURES: ${failures.join(', ')}`);
  process.exit(failures.length === 0 ? 0 : 1);
}
main().catch((e) => { console.error('E2E ERROR', e); process.exit(1); });
