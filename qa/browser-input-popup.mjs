const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-phone-education-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));assert(manifest.permissions.includes('debugger'),'The shipped manifest must declare debugger as required');assert(!manifest.optional_permissions?.includes('debugger'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(p=>p!=='downloads');manifest.host_permissions.push('https://job-boards.greenhouse.io/*');
// Legacy popup harness only. The shipped extension uses the side panel.
manifest.action.default_popup='popup.html';
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/browser-input.js',(await readFile(ext+'/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';","const requireAccess=async()=>({email:'fixture'});"));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`  if(config?.token==='fixture') {if(path==='/resume/tailor'){globalThis.tailorJob=JSON.parse(file);return {id:'fixture',state:'running'};}if(path==='/resume/tailor/status'){await new Promise(r=>setTimeout(r,500));return {id:'fixture',state:'complete'};}if(path==='/resume/tailor/download'){
 const [tab]=await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'});
 const key='input-result:'+tab.id;
 if((await chrome.storage.session.get(key))[key]?.status!=='complete')throw Error('Resume downloaded before field completion');
 }if(path==='/resume/tailor/download')return {id:'generated',name:'James Han.pdf',mimeType:'application/pdf',size:12,base64:'JVBERi1maXh0dXJl'};if(path==='/api/auth/session')return {email:'winter@astra.ai'};if(path==='/health')return {ok:true};if(path==='/jobs/status')return {saved:globalThis.fixtureSaved!==false};if(path==='/jobs/remove'){globalThis.fixtureSaved=false;return {saved:false,message:'Removed from Notion'}};if(path==='/jobs'){globalThis.fixtureSaved=true;return {saved:true,message:'Saved to Notion'}};if(path==='/drive/resume')return {connected:false,file:null};if(path==='/google/connections')return {configured:true,drive:{connected:false},gmail:{connected:false}};if(path==='/applications/search')return {state:'unresolved',message:'Could not identify this company. Add its Company Name to the job record in Notion, then refresh.',results:[]};}
  let response;`));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:process.env.EINER_HEADED!=='1',acceptDownloads:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
c.setDefaultTimeout(30000);
try{
 console.log('Chrome launched');
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await c.route('https://job-boards.greenhouse.io/**',async r=>r.fulfill({contentType:'text/html',body:(await readFile('qa/fixtures/greenhouse-selects.html','utf8')).replace('<body>', '<body><h1>Engineer at Example</h1><div class="job__description">Build reliable Python and FastAPI APIs. Work with an experienced team on MongoDB and AWS applications. Benefits include paid leave and healthcare.</div>')}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 await job.addStyleTag({content:'.education--container{margin-top:1600px}'});
 await job.evaluate(()=>{window.events={mouse:0,wheel:0,key:0};for(const [event,key] of [['mousemove','mouse'],['wheel','wheel'],['keydown','key']])document.addEventListener(event,e=>{if(e.isTrusted)window.events[key]++},{passive:true})});
 const saves=[];const ui=await c.newPage();await c.route('https://e-astra.duckdns.org/**',r=>{const path=new URL(r.request().url()).pathname;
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
 console.log('Fixture profile ready');
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();await ui.locator('.form-field').first().waitFor();
 const mark=ui.locator('.form-field-name').filter({hasText:'First Name'}).locator('.required-mark');
 assert.equal(await mark.innerText().then(t=>t.trim()),'*');
 assert.equal(await mark.evaluate(el=>getComputedStyle(el).color),'rgb(185, 28, 28)');
 assert.equal(await ui.locator('#review-required').count(),0);
 assert.doesNotMatch(await ui.locator('#form-fields').innerText(),/Complete on the job page|\bRequired\b/);
 console.log('Form discovered');
 assert.equal(await ui.locator('#scan-fields,#fill-fields').count(),0);
 assert(await ui.locator('#history-error').isHidden());
 const attachBox=await ui.locator('#attach').boundingBox(),pinBox=await ui.locator('.pin-control').boundingBox();assert(attachBox.x+attachBox.width<=pinBox.x);
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Remove'&&!document.querySelector('#attach').disabled);
 await job.bringToFront();await ui.evaluate(()=>document.querySelector('#attach').click());
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Attach'&&!document.querySelector('#attach').disabled);
 await ui.evaluate(()=>document.querySelector('#attach').click());
 await ui.waitForFunction(()=>document.querySelector('#attach b').textContent==='Remove'&&!document.querySelector('#attach').disabled);

 console.log('Opening real popup');
 await job.bringToFront();await worker.evaluate(()=>chrome.action.openPopup());
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#apply')?.disabled===false);
 // Playwright's programmatic click has no Chrome permission user gesture. Downloads is
 // already granted in the fixture manifest; simulate only accepting that permission.
 await ui.evaluate(()=>{const popup=chrome.extension.getViews({type:'popup'})[0];popup.chrome.permissions.request=async()=>true;popup.document.querySelector('#apply').click();});
 console.log('Apply clicked');
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'}))[0].id);
 if(process.env.EINER_SWITCH_TAB){
  await job.waitForFunction(()=>document.querySelector('#first_name').value.length>0);
  await ui.bringToFront();
  await ui.evaluate(()=>{
   const sentinel=document.createElement('input');
   sentinel.id='other-tab';sentinel.value='unchanged';document.body.prepend(sentinel);sentinel.focus();
  });
  assert.equal(await worker.evaluate(async id=>(await chrome.tabs.get(id)).active,tabId),false);
 }
 let outcome;
 for(let attempt=0;attempt<180;attempt++) {
  outcome=await worker.evaluate(async tabId=>(await chrome.storage.session.get('tailor-result:'+tabId))['tailor-result:'+tabId],tabId);
  if(attempt%15===0)console.log('Apply progress',outcome||await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent));
  if(outcome&&outcome.status!=='running')break;
  await new Promise(resolve=>setTimeout(resolve,1000));
 }
 assert.equal(outcome?.status,'complete',outcome?.message);assert(outcome.message.includes('PDF selected'));
 assert.equal(await job.locator('input[type=file]').first().evaluate(el=>el.files[0]?.name),'James Han.pdf');
 const downloads=await worker.evaluate(()=>chrome.downloads.search({}));assert.equal(downloads.length,1);assert.equal(downloads[0].state,'complete');assert.equal((await readFile(downloads[0].filename)).toString(),'%PDF-fixture');
 assert((await worker.evaluate(()=>globalThis.tailorJob.description)).includes('healthcare'));
 assert(!await job.evaluate(()=>window.submitted),'Apply must never submit the form');
 assert.equal(await job.locator('#phone').inputValue(),'4165550198');
 assert.equal(await job.locator('#linkedin').inputValue(),'https://www.linkedin.com/in/einer-fixture');
 assert.equal((await worker.evaluate(()=>chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']}))).length,0);
 const events=await job.evaluate(()=>window.events);
 console.log('Foreground input',events);
 for(const [kind,count] of Object.entries(events))assert(count>0,'Missing foreground '+kind+' input');
 const [result]=await ui.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>einerGreenhouse.scan()}),tabId);
 assert.deepEqual(result.result.fields.filter(f=>f.automatic&&f.status!=='filled').map(f=>[f.kind,f.status,f.error]),[]);
 assert.equal(result.result.fields.filter(f=>f.status==='filled').length,14);
 if(process.env.EINER_SWITCH_TAB){
  assert.equal(await worker.evaluate(async id=>(await chrome.tabs.get(id)).active,tabId),false);
  assert.equal(await ui.locator("#other-tab").inputValue(),"unchanged");
 }
 // Reopening the toolbar popup requires a focused Chrome window, just like a user click.
 await job.bringToFront();
 await worker.evaluate(async id=>{
  const {windowId}=await chrome.tabs.get(id);
  await chrome.windows.update(windowId,{focused:true});
  await chrome.action.openPopup({windowId});
 },tabId);
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelectorAll('.success').length===14);
 console.log('PASS: Apply captures the job, waits for generation, downloads and attaches the PDF, and completes all 14 fields after Chrome closes the real toolbar popup; reopening shows verified results.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
