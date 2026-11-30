// Day-1 spike: check Gemini Nano (Prompt API) availability in this VM's Chrome.
// Usage: node spike/nano-check.mjs [--download]
// Without --download: reports LanguageModel.availability() only (fast).
// With --download: also attempts LanguageModel.create() to trigger the model download.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const execFileAsync = promisify(execFile);
const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROFILE = path.join(HOME, 'workspace/probe-home-check/spike/chrome-profile');
const PORT = 9223;
const DO_DOWNLOAD = process.argv.includes('--download');

async function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function getJson(url) {
  const res = await fetch(url);
  return res.json();
}

async function main() {
  fs.mkdirSync(PROFILE, { recursive: true });
  const args = [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--no-default-browser-check',
    '--disable-gpu',
    '--enable-features=PromptApiForGeminiNanoMultimodalInput,PromptAPI',
    '--enable-logging=stderr',
    '--v=0',
    'about:blank',
  ];
  const chrome = execFile(CHROME, args, () => {});
  chrome.stderr?.on('data', () => {}); // silence

  // Wait for DevTools endpoint
  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${PORT}/json/list`); break; } catch { await sleep(500); }
  }
  if (!targets) { console.log('FAIL: DevTools endpoint never came up'); chrome.kill(); process.exit(1); }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method) { events.push(msg); }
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
    if (r.result?.exceptionDetails) return { error: r.result.exceptionDetails.exception?.description || JSON.stringify(r.result.exceptionDetails) };
    return { value: r.result?.result?.value };
  }

  const out = {};
  out.chromeVersion = (await evaljs('navigator.userAgent')).value;
  out.languageModelExists = (await evaljs(`typeof LanguageModel !== 'undefined'`)).value;
  out.summarizerExists = (await evaljs(`typeof Summarizer !== 'undefined'`)).value;
  out.availability = await evaljs(`LanguageModel.availability()`);
  out.availabilityImage = await evaljs(`LanguageModel.availability({ expectedInputs: [{ type: 'image' }] })`);
  out.availabilityText = await evaljs(`LanguageModel.availability({ expectedInputs: [{ type: 'text' }] })`);
  out.hardwareConcurrency = (await evaljs('navigator.hardwareConcurrency')).value;
  out.deviceMemoryGB = (await evaljs('navigator.deviceMemory')).value;

  console.log(JSON.stringify(out, null, 2));

  if (DO_DOWNLOAD && out.availability?.value === 'downloadable') {
    console.log('--- attempting model download via LanguageModel.create() (may take a long time) ---');
    const create = await send('Runtime.evaluate', {
      expression: `(async () => { const s = await LanguageModel.create({ expectedInputs: [{type:'text'},{type:'image'}] }); return 'created'; })()`,
      awaitPromise: true, returnByValue: true,
    });
    console.log('create result:', JSON.stringify(create.result?.result?.value ?? create.result?.exceptionDetails?.exception?.description));
  }
  ws.close();
  chrome.kill();
  process.exit(0);
}

main().catch(e => { console.error('SPIKE ERROR', e); process.exit(1); });
