const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-phone-education-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));assert(manifest.permissions.includes('debugger'),'The shipped manifest must declare debugger as required');assert(!manifest.optional_permissions?.includes('debugger'));manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/browser-input.js',(await readFile(ext+'/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';","const requireAccess=async()=>({email:'fixture'});"));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`  if(config?.token==='fixture') {if(path==='/api/auth/session')return {email:'winter@astra.ai'};if(path==='/health')return {ok:true};if(path==='/jobs/status')return {saved:globalThis.fixtureSaved!==false};if(path==='/jobs/remove'){globalThis.fixtureSaved=false;return {saved:false,message:'Removed from Notion'}};if(path==='/jobs'){globalThis.fixtureSaved=true;return {saved:true,message:'Saved to Notion'}};if(path==='/drive/resume')return {connected:false,file:null};if(path==='/google/connections')return {configured:true,drive:{connected:false},gmail:{connected:false}};if(path==='/applications/search')return {state:'unresolved',message:'Could not identify this company. Add its Company Name to the job record in Notion, then refresh.',results:[]};}
  let response;`));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:process.env.EINER_HEADED!=='1',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
c.setDefaultTimeout(180000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await c.route('https://job-boards.greenhouse.io/**',async r=>r.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse-selects.html','utf8')}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 await job.addStyleTag({content:'.education--container{margin-top:1600px}'});
 await job.evaluate(()=>{window.events={mouse:0,wheel:0,key:0};for(const [event,key] of [['mousemove','mouse'],['wheel','wheel'],['keydown','key']])document.addEventListener(event,e=>{if(e.isTrusted)window.events[key]++},{passive:true})});
 const saves=[];const ui=await c.newPage();await c.route('http://127.0.0.1:8765/**',r=>{const path=new URL(r.request().url()).pathname;
  if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return r.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/health'||path==='/api/auth/logout')return r.fulfill({json:{ok:true}});
  if(path==='/applications/search')return r.fulfill({json:{state:'ready',company:'Example',since:'2026-09-11',results:[]}});
  if(path==='/profiles/save'){saves.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,sourceDigest:null}})}
  if(path==='/google/connections')return r.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });await ui.goto('chrome-extension://'+id+'/popup.html');
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'james',name:'James Han',title:'Engineer',location:'Toronto',email:'james@example.test',linkedinUrl:'https://www.linkedin.com/in/einer-fixture',phone:'+1 416 555 0198',createdAt:1,education:[{institution:'Example University',degree:'BSc',fieldOfStudy:'Computer Science',gpa:'3.8',startDate:'2018',endDate:'2022',description:''},{institution:'Second University',degree:'MSc',fieldOfStudy:'Physics',gpa:'4.0',startDate:'2022',endDate:'2024',description:''}],workHistory:[]});tx.oncomplete=resolve});db.close()});
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();await ui.locator('.form-field').first().waitFor();
 assert.equal(await ui.locator('#scan-fields,#fill-fields').count(),0);
 assert(await ui.locator('#history-error').isHidden());
 const attachBox=await ui.locator('#attach').boundingBox(),pinBox=await ui.locator('.pin-control').boundingBox();assert(attachBox.x+attachBox.width<=pinBox.x);
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Remove'&&!document.querySelector('#attach').disabled);
 await job.bringToFront();await ui.evaluate(()=>document.querySelector('#attach').click());
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Attach'&&!document.querySelector('#attach').disabled);
 await ui.evaluate(()=>document.querySelector('#attach').click());
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Remove'&&!document.querySelector('#attach').disabled);
 await ui.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/applications.png'});
 await job.bringToFront();await worker.evaluate(()=>chrome.action.openPopup());
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#apply')?.disabled===false);
 await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0].document.querySelector('#apply').click());
 const tabId=await ui.evaluate(async()=>(await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'}))[0].id);
 let outcome;
 for(let attempt=0;attempt<180;attempt++) {
  outcome=await ui.evaluate(async tabId=>(await chrome.storage.session.get('input-result:'+tabId))['input-result:'+tabId],tabId);
  if(outcome&&outcome.status!=='running')break;
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 assert.equal(outcome?.status,'complete');assert.equal(outcome.message,'');
 assert.equal(await job.locator('#phone').inputValue(),'4165550198');
 assert.equal(await job.locator('#linkedin').inputValue(),'https://www.linkedin.com/in/einer-fixture');
 assert.equal((await worker.evaluate(()=>chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']}))).length,0);
 const [result]=await ui.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>einerGreenhouse.scan()}),tabId);
 assert.equal(result.result.fields.filter(f=>f.status==='filled').length,14);
 await worker.evaluate(()=>chrome.action.openPopup());
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelectorAll('.success').length===14);
 console.log('PASS: background completes all 14 fields after Chrome closes the real toolbar popup; reopening shows verified results.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
