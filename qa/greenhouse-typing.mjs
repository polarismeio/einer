// Greenhouse text fields filled through the shipped page scripts and the shipped background input code,
// typed as overlapping, uneven key presses. Everything runs in one Chromium page; no network.
const playwright=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright'),chromium=playwright.chromium||playwright.default.chromium;
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {InputRhythm,keyDescriptor} from '../extension/input-rhythm.js';
const url='https://job-boards.greenhouse.io/example/jobs/1';
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
const context=await browser.newContext({viewport:{width:1280,height:900}}),page=await context.newPage();
await page.route(url,async route=>route.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse.html','utf8')}));
await page.goto(url);
const cdp=await context.newCDPSession(page);
let listener;const tab={id:1,active:true,url},events=()=>({addListener(){}});
const chrome={runtime:{getURL:p=>'chrome-extension://t/'+p,onMessage:{addListener:fn=>{listener=fn}}},tabs:{get:async()=>tab,onRemoved:events(),onUpdated:events(),onActivated:events()},
 scripting:{executeScript:async()=>[{documentId:'doc',result:url}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:(_,method,params)=>cdp.send(method,params),onDetach:events()}};
const source=(await readFile('extension/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';",'const requireAccess=async()=>{};').replace("import {InputRhythm,keyDescriptor} from './input-rhythm.js';",'').replace('export function','function').replace(/^export \{.*\};$/gm,'')+'';
const background={InputRhythm,keyDescriptor,performance,chrome,URL,crypto:webcrypto,setTimeout,clearTimeout};vm.runInNewContext(source,background);const api={open:(message,sender)=>new Promise(resolve=>listener(message,sender,resolve))};
const popup={url:'chrome-extension://t/popup.html'},started=await api.open({type:'einer-input-start',tabId:1,documentId:'doc',url},popup);assert(started.ok,started.error);
// The page's chrome.runtime.sendMessage goes to the background code above.
await page.exposeFunction('einerBackground',message=>new Promise(resolve=>listener(message,{url,tab:{id:1},frameId:0,documentId:'doc'},resolve)));
await page.addInitScript(()=>{globalThis.chrome={runtime:{onMessage:{addListener(){}},getURL:p=>'chrome-extension://t/'+p,sendMessage:message=>message.type==='einer-input'?globalThis.einerBackground(message):Promise.resolve({ok:false})}}});
await page.reload();page.on('pageerror',e=>console.log('pageerror',e.message));
page.on('console',m=>console.log('console',m.text()));
for(const file of ['resume-controls.js','form-controls.js','ashby-form.js','zoho-form.js','workable-form.js','application-options.js','greenhouse-form.js']){try{await page.addScriptTag({content:await readFile('extension/'+file,'utf8')});}catch(e){console.log('load failed',file,e.message)}}
const scanned=await page.evaluate(()=>globalThis.einerGreenhouse.scan());
console.log('fields found',scanned.fields.map(f=>f.kind).join(','));
const values={firstName:'Alexandra',lastName:'Montgomery-Reed',email:'alexandra.reed@example.com'};
const fields=scanned.fields.filter(f=>values[f.kind]).map(f=>({id:f.id,value:values[f.kind]}));
assert(fields.length>=2,'fixture has too few text fields');
const result=await page.evaluate(request=>globalThis.einerGreenhouse.run(request),{url,documentKey:scanned.documentKey,inputToken:started.token,values:Object.fromEntries(scanned.fields.filter(f=>values[f.kind]).map(f=>[f.kind+':'+f.educationIndex,{value:values[f.kind]}])),fields});
const typed=await page.evaluate(()=>[...document.querySelectorAll('input[type=text],input[type=email],input:not([type])')].map(e=>e.value).filter(Boolean));
console.log('typed',typed);
for(const field of fields)assert(typed.includes(field.value),'field not retained: '+field.value);
await api.open({type:'einer-input-stop',token:started.token,tabId:1},popup);
await browser.close();console.log('ok');
