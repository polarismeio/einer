// Offline hosted Workable form with simulated Astra responses and file selection.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://apply.workable.com/*');
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume/choose-folder')return {url:'https://accounts.google.com/o/oauth2/v2/auth?allow_folder_selection=true'};
  if(path==='/drive/resume')return {connected:true,file:{id:'template',name:'template.docs',mimeType:'application/vnd.google-apps.document'}};
  if(path==='/applications/preferences')return {gender:'Man',orientation:'Decline',race:'East Asian',veteran:'No',disability:'No',sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'};
  if(path==='/applications/questions'){globalThis.asked=JSON.parse(file).questions;return {answers:globalThis.asked.map((_,i)=>'Fixture answer '+i)};}
  if(path==='/applications/map-questions')return {keys:JSON.parse(file).labels.map(()=> 'manual')};
  if(path==='/applications/compensation')return {midpoint:250000};
  if(path==='/resume/tailor'){globalThis.posting=JSON.parse(file);globalThis.starts=(globalThis.starts||0)+1;return {id:'task',state:'complete'};}
  if(path==='/resume/tailor/download')return {id:'pdf',name:'Jane Test.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();


 const start='https://apply.workable.com/skylight-frame/j/67A8458023/',destination=start+'apply/';
 const heading='<title>Engineer - Skylight</title><h1 data-ui="job-title">Engineer</h1>';
 const postingData={'@type':'JobPosting',title:'Engineer',description:'Build great applications. '.repeat(10),hiringOrganization:{name:'Skylight'}};
 const detail=heading+'<script type="application/ld+json">'+JSON.stringify(postingData)+'</script><a data-ui="application-form-tab" href="'+destination+'">Application</a>';
 const form=heading+`<form data-ui="application-form">
 <input name="firstname"><input name="lastname"><input name="email" type="email">
 <div data-ui="phone"><button type="button" class="iti__selected-country" aria-label="United States (+1)"></button><input name="phone" type="tel"></div>
 <input type="file"><input type="file" data-ui="resume" required>
 <label>Cover letter<textarea name="cover_letter" required></textarea></label>
 <span id="auth">Are you legally authorized to work in the United States without sponsorship?</span>
 <fieldset aria-labelledby="auth"><label><input type="radio" name="QA_1" required>YES</label><label><input type="radio" name="QA_1" required>NO</label></fieldset>
 <label>Tell us about your recent experience.<textarea required name="QA_2"></textarea></label>
 <label>Tell us about your projects.<textarea required name="QA_3"></textarea></label>
 <button type="submit" data-ui="apply-button">Submit application</button></form>`;
 const replay=process.env.EINER_WORKABLE_REPLAY;
 const pages=new Map([[start,replay?await readFile('/tmp/work-posting.html','utf8'):detail],[destination,replay?await readFile('/tmp/work-form.html','utf8'):form]]);
 await job.route('**/*',r=>pages.has(r.request().url())&&r.request().method()==='GET'?r.fulfill({contentType:'text/html; charset=utf-8',headers:{'Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'none'"},body:pages.get(r.request().url())}):r.abort());
 await job.addInitScript(()=>document.addEventListener('submit',e=>{window.sent=true;e.preventDefault();}));
 await job.goto(start);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane Test',phoneCountry:'US',phoneCountryCode:'+1',phone:'5125550100',linkedinUrl:'https://www.linkedin.com/in/einer-test-example/',location:'Seattle, WA, United States',city:'Seattle',addressLine:'100 Test Ave',postalCode:'02108',applicationAnswers:{sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'},email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://apply.workable.com/*'}))[0].id);
 await job.bringToFront();await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document.querySelector('#fill-profile')?.value==='jane'&&!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').disabled);
 assert.equal(job.url(),start);
 assert(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#submit-application').hidden));
 await ui.evaluate(()=>{const p=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));p.chrome.permissions.request=async()=>true;p.document.querySelector('#apply').click()});
 async function waitForApply(){
  let result;
  for(let i=0;i<250;i++){
   await job.waitForTimeout(150);
   result=await worker.evaluate(async id=>(await chrome.storage.session.get('tailor-result:'+id))['tailor-result:'+id],tabId);
   if(result&&result.status!=='running')break;
  }
  assert(result,'Apply did not start');
  assert.equal(result.status,'complete',result.message);
  return result;
 }
 const result=await waitForApply();

 assert.equal(result.url,destination);
 const posting=await worker.evaluate(()=>globalThis.posting);
 assert.equal(posting.company,'Skylight');
 assert(posting.description.length>100);
 for(const [key,value] of Object.entries({firstname:'Jane',lastname:'Test',email:'jane@example.test'}))
  assert.equal(await job.locator('input[name='+key+']').inputValue(),value,key);
 assert.match(await job.locator('input[name=phone]').inputValue(),/512/);
 assert.equal(await job.locator('input[data-ui=resume]').evaluate(el=>el.files[0]?.name),'Jane Test.pdf');
 assert.equal(await job.evaluate(()=>[...document.querySelectorAll('input[type=file]')].filter(el=>el.files.length).length),1);
 assert.equal(await job.locator('fieldset input[type=radio]').first().isChecked(),true);
 assert.deepEqual(await job.locator('textarea[required]').evaluateAll(nodes=>nodes.map(n=>n.value)),['Fixture answer 0','Fixture answer 1','Fixture answer 2']);
 await job.locator('input[name=firstname]').fill('Edited');
 await worker.evaluate(id=>chrome.storage.session.remove('tailor-result:'+id),tabId);
 await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#apply').disabled));
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
 await waitForApply();
 assert.equal(await job.locator('input[name=firstname]').inputValue(),'Edited');
 assert.equal(await worker.evaluate(()=>globalThis.starts),1);
 assert.equal(await job.evaluate(()=>window.sent),undefined);


 console.log('Workable passed',replay?'rendered posting':'fixture');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
