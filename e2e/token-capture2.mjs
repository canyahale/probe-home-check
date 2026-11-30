// Token capture against `vite preview` (production build, no HMR): drive one
// observe click with VITE_FIREBASE_APPCHECK_DEBUG=true baked in; the SDK
// prints the debug token locally before any network call.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const HOME = os.homedir();
const CHROME = path.join(HOME, '.cache/ms-playwright/chromium-1248/chrome-linux64/chrome');
const PROJECT = path.join(HOME, 'workspace/probe-home-check');
const PROFILE = path.join(PROJECT, 'e2e/token-profile'); // persistent on purpose
const PORT = 9238;
const PHOTO = path.join(PROJECT, 'e2e/media-generation-live-test-damp-wall-0-cfc9df6c-615f-4db7-a92d-f6a55eb4bb56.jpg');
function sleep(ms){return new Promise(r=>setTimeout(r,ms));}
async function getJson(u){const r=await fetch(u);return r.json();}
const server = spawn('npx',['vite','preview','--port','5173','--host','127.0.0.1','--strictPort'],{cwd:PROJECT,stdio:'ignore'});
await sleep(4000);
const chrome = execFile(CHROME,['--headless=new',`--remote-debugging-port=${PORT}`,`--user-data-dir=${PROFILE}`,'--no-first-run','--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--window-size=1280,900','http://127.0.0.1:5173/'],()=>{});
chrome.stderr?.on('data',()=>{});
let targets=null;
for(let i=0;i<40;i++){try{targets=await getJson(`http://127.0.0.1:${PORT}/json/list`);break;}catch{await sleep(500);}}
if(!targets){console.log('FAIL: no DevTools');server.kill();process.exit(1);}
const page=targets.find(t=>t.type==='page');
const ws=new WebSocket(page.webSocketDebuggerUrl);
await new Promise((res,rej)=>{ws.onopen=res;ws.onerror=rej;});
let id=0;const pending=new Map();const lines=[];
ws.onmessage=(ev)=>{const m=JSON.parse(ev.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}else if(m.method==='Runtime.consoleAPICalled'){lines.push(`[${m.params.type}] `+m.params.args.map(a=>a.value??a.description??'').join(' '));}else if(m.method==='Runtime.exceptionThrown'){lines.push('[exception] '+(m.params.exceptionDetails.exception?.description||''));}};
const send=(method,params={})=>new Promise((resolve)=>{const mid=++id;pending.set(mid,resolve);ws.send(JSON.stringify({id:mid,method,params}));});
const evaljs=async(e)=>{const r=await send('Runtime.evaluate',{expression:e,awaitPromise:true,returnByValue:true});if(r.result?.exceptionDetails)return{error:r.result.exceptionDetails.exception?.description||'eval error'};return{value:r.result?.result?.value};};
const text=async()=>(await evaljs(`document.body.innerText`)).value??'';
await send('Runtime.enable');
for(let i=0;i<60;i++){if((await text()).includes('Is this damp'))break;await sleep(500);}
await evaljs(`location.hash = '#/check'`);
await sleep(1200);
const doc=await send('DOM.getDocument',{depth:-1});
const input=await send('DOM.querySelector',{nodeId:doc.result.root.nodeId,selector:'input[type=file]'});
console.log('file input found:', !!input.result.nodeId);
if(input.result.nodeId){
  await send('DOM.setFileInputFiles',{files:[PHOTO],nodeId:input.result.nodeId});
  await sleep(1000);
  const clicked=await evaljs(`(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Describe what it sees'));if(!b)return 'no-button';b.click();return 'clicked'})()`);
  console.log('click:', JSON.stringify(clicked));
  await sleep(3000);
  console.log('phase text:', (await text()).slice(0,300).replace(/\n/g,' | '));
  for(let i=0;i<75;i++){if(lines.some(l=>/AppCheck debug token/i.test(l)))break;await sleep(1000);}
}
fs.writeFileSync(path.join(PROJECT,'e2e/token-console2.log'), lines.join('\n'));
const tok=lines.filter(l=>/AppCheck debug token/i.test(l));
console.log(tok.length?tok.join('\n'):'(no AppCheck debug token line seen)');
console.log('total console lines:', lines.length);
ws.close();chrome.kill();server.kill();process.exit(0);
