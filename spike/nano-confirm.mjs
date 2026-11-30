// Spike v2: serve confirm.html over localhost, launch Chrome with Prompt API flags
// AND chrome://flags experiments via Preferences, then read window.__result.
// Usage: node spike/nano-check2.mjs
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const SPIKE_DIR = path.join(HOME, 'workspace/probe-home-check/spike');
const PROFILE = path.join(SPIKE_DIR, 'chrome-profile2');
const PORT = 9224;
const HTTP_PORT = 8901;
const PROXY = process.env.https_proxy || process.env.HTTPS_PROXY || '';

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function getJson(url) { const res = await fetch(url); return res.json(); }

async function main() {
  // 1. HTTP server for the test page
  const server = spawn('python3', ['-m', 'http.server', String(HTTP_PORT), '--bind', '127.0.0.1'], { cwd: SPIKE_DIR, stdio: 'ignore' });
  await sleep(800);

  // 2. Pre-seed Preferences with chrome://flags experiments
  fs.mkdirSync(PROFILE, { recursive: true });
  const prefs = {
    browser: {
      enabled_labs_experiments: [
        'prompt-api-for-gemini-nano-multimodal-input@1',
        'prompt-api-for-gemini-nano@1',
        'optimization-guide-model-execution@1',
      ],
    },
  };
  fs.writeFileSync(path.join(PROFILE, 'Preferences'), JSON.stringify(prefs));

  const args = [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${PROFILE}`,
    '--no-first-run',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--disable-gpu',
    '--enable-features=PromptAPI,PromptApiForGeminiNano,PromptApiForGeminiNanoMultimodalInput,OptimizationGuideModelExecution,ModelExecutionCapability',
    `http://127.0.0.1:${HTTP_PORT}/confirm.html`,
  ];
  const chrome = execFile(CHROME, args, () => {});
  chrome.stderr?.on('data', () => {});

  let targets = null;
  for (let i = 0; i < 40; i++) {
    try { targets = await getJson(`http://127.0.0.1:${PORT}/json/list`); break; } catch { await sleep(500); }
  }
  if (!targets) { console.log('FAIL: DevTools endpoint never came up'); chrome.kill(); server.kill(); process.exit(1); }
  const page = targets.find(t => t.type === 'page' && t.url.includes('confirm.html')) || targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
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

  // wait for the page's async result
  await send('Runtime.enable');
  await send('Log.enable');
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) { pending.get(msg.id)(msg); pending.delete(msg.id); }
    else if (msg.method === 'Runtime.exceptionThrown') { console.log('PAGE EXCEPTION:', JSON.stringify(msg.params.exceptionDetails).slice(0, 500)); }
    else if (msg.method === 'Runtime.consoleAPICalled') { console.log('PAGE CONSOLE:', JSON.stringify(msg.params.args).slice(0, 300)); }
  };
  console.log('readyState:', JSON.stringify(await evaljs(`document.readyState`)));
  console.log('bodyHTML:', JSON.stringify(await evaljs(`document.body ? document.body.innerHTML.slice(0,200) : 'no body'`)));
  console.log('typeof __result:', JSON.stringify(await evaljs(`typeof window.__result`)));
  console.log('typeof LanguageModel:', JSON.stringify(await evaljs(`typeof LanguageModel`)));
  console.log('isSecureContext:', JSON.stringify(await evaljs(`window.isSecureContext`)));
  let result = null;
  for (let i = 0; i < 30; i++) {
    const r = await evaljs(`(async () => window.__result ? await window.__result : 'pending')()`);
    if (r.value && r.value !== 'pending') { result = r.value; break; }
    await sleep(1000);
  }
  console.log(JSON.stringify({ url: page.url, result }, null, 2));
  ws.close();
  chrome.kill();
  server.kill();
  process.exit(0);
}
main().catch(e => { console.error('SPIKE ERROR', e); process.exit(1); });
