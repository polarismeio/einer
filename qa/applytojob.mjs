// Offline hosted ApplyToJob form with simulated Astra responses and file selection.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://return.applytojob.com/*');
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
 const start='https://return.applytojob.com/apply/arXsNeC0v2/Senior-FullStack-Engineer-Internal-Platform';
 const posting={'@type':'JobPosting',title:'Senior Full-Stack Engineer - Internal Platform',description:'Build and maintain the internal sales platform. '.repeat(5),hiringOrganization:{name:'Return'}};
 const sample=`<script type="application/ld+json">${JSON.stringify(posting)}</script>
 <form id="form_submit_new_resume" method="post">
 ${['firstname','lastname','email','phone','address','city','state','postal'].map(name=>'<input id="resumator-'+name+'-value">').join('')}
 <a id="resumator-choose-upload" href="#">Attach resume</a>
 <div id="resumator-resume-upload-wrapper" class="none"><input type="file" id="resumator-resume-value"></div>
 <textarea id="resumator-resumetext-value" class="none"></textarea>
 <label for="resumator-questionnaire-q1">Describe a production data bug you fixed.</label><textarea id="resumator-questionnaire-q1"></textarea>
 <label for="resumator-questionnaire-q2">Which sales workflow would you automate?</label><textarea id="resumator-questionnaire-q2"></textarea>
 <label for="resumator-questionnaire-q3">What is your salary expectation?</label><input id="resumator-questionnaire-q3">
 <input type="file" id="unrelated"><button>Submit</button></form>`;
 // Optionally replay the public HTML with scripts and external requests disabled.
 const html=process.env.EINER_JAZZ_HTML?await readFile(process.env.EINER_JAZZ_HTML,'utf8'):sample;
 const body=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'"><style>.none{display:none!important}</style>${html}`;
 await job.route('**/*',r=>r.request().url()===start&&r.request().method()==='GET'?r.fulfill({contentType:'text/html; charset=utf-8',body}):r.abort());
 await job.goto(start);
 await job.evaluate(()=>{
  document.addEventListener('submit',e=>{window.sent=true;e.preventDefault();});
  document.querySelector('#resumator-choose-upload').onclick=e=>{
   e.preventDefault();
   document.querySelector('#resumator-resume-upload-wrapper').classList.remove('none');
  };
 });
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane Test',phoneCountry:'US',phoneCountryCode:'+1',phone:'5125550100',linkedinUrl:'https://www.linkedin.com/in/einer-test-example/',location:'Seattle, WA',city:'Seattle',addressLine:'100 Test Ave',postalCode:'02108',applicationAnswers:{sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'},email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://return.applytojob.com/*'}))[0].id);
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
 assert.equal(result.url,start);
 assert.equal((await worker.evaluate(()=>globalThis.posting)).company,'Return');
 for(const [name,expected] of Object.entries({firstname:'Jane',lastname:'Test',email:'jane@example.test',address:'100 Test Ave',city:'Seattle',postal:'02108',state:'WA'}))
  assert.equal(await job.locator('#resumator-'+name+'-value').inputValue(),expected,name);
 assert.match(await job.locator('#resumator-phone-value').inputValue(),/512/);
 assert.deepEqual(await job.locator('textarea[id^=resumator-questionnaire]').evaluateAll(nodes=>nodes.map(n=>n.value)),['Fixture answer 0','Fixture answer 1']);
 assert.equal(await job.locator('input[id^=resumator-questionnaire]').inputValue(),'250000');
 assert.equal(await job.locator('#resumator-resume-value').evaluate(el=>el.files[0]?.name),'Jane Test.pdf');
 assert.equal(await job.locator('#resumator-resume-value').isVisible(),true);
 assert.equal(await job.evaluate(()=>window.sent),undefined);
 assert.equal(await job.evaluate(()=>[...document.querySelectorAll('input[type=file]')].some(el=>el.id!=='resumator-resume-value'&&el.files.length)),false);
 await job.locator('#resumator-firstname-value').fill('Edited');
 await worker.evaluate(id=>chrome.storage.session.remove('tailor-result:'+id),tabId);
 await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#apply').disabled));
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
 await waitForApply();
 assert.equal(await job.locator('#resumator-firstname-value').inputValue(),'Edited');
 assert.equal(await worker.evaluate(()=>globalThis.starts),1);
 assert.equal(await job.evaluate(()=>window.sent),undefined);
 await job.evaluate(()=>{
  document.querySelector('#resumator-resume-value').value='';
  document.querySelector('#resumator-resumetext-value').value='Previously pasted resume';
 });
 const restored=await worker.evaluate(async tabId=>(await chrome.scripting.executeScript({target:{tabId},func:()=>globalThis.einerGreenhouse.resumeScan()}))[0].result,tabId);
 assert.equal(restored.attached,true);
 console.log('PASS: ApplyToJob profile, optional questions, pay, résumé, reapply and manual submission.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
