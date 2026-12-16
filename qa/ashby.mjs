// Offline hosted Ashby form with simulated Astra responses and file selection.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const embedded=!!process.env.EINER_ASHBY_EMBED;
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://jobs.ashbyhq.com/*');
if(embedded)manifest.host_permissions.push('https://careers.example.test/*');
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
  if(path==='/applications/questions'){globalThis.asked=JSON.parse(file).questions;return {answers:['I enjoy working with teams to build reliable software.']};}
  if(path==='/applications/map-questions')return {keys:JSON.parse(file).labels.map(()=> 'manual')};
  if(path==='/applications/compensation'&&JSON.parse(file).description.includes('225000 - $275000'))return {midpoint:250000};
  if(path==='/resume/tailor'){globalThis.starts=(globalThis.starts||0)+1;return {id:'task',state:'complete'};}
  if(path==='/resume/tailor/download')return {id:'pdf',name:'Jane Test.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();
 const entry=(path,title,control)=>`<div data-field-path="${path}"><label class="ashby-application-form-question-title _required_test">${title}</label>${control}</div>`;
 const radios=(path,title,choices)=>entry(path,title,'<fieldset>'+choices.map(text=>`<label><input type="radio" name="${path}">${text}</label>`).join('')+'</fieldset>');
 const posting={'@type':'JobPosting',title:'Engineer',description:'Build applications and maintain web services. '.repeat(5),hiringOrganization:{name:'Example'},baseSalary:{currency:'USD',value:{unitText:'YEAR',minValue:225000,maxValue:275000}}};
 const body=`<script type="application/ld+json">${JSON.stringify(posting)}</script>
 <input type="file" id="parser">
 <div class="ashby-application-form-container">
 ${entry('_systemfield_name','Name','<input required>')}
 ${entry('_systemfield_email','Email','<input type="email" value="existing@example.test"><input name="communicationConsent" type="radio">')}
 ${entry('website','Website','<p>LinkedIn, Github, personal website, etc.</p><input required placeholder="Type here...">')}
 ${entry('_systemfield_location','Location','<input role="combobox" aria-controls="cities"><div id="cities"></div>')}
 ${entry('_systemfield_resume','Resume','<div><input type="file" id="_systemfield_resume"><span>Accepted files: .pdf, .docx</span><span id="filename"></span></div>')}
 ${entry('cover','Cover letter','<input type="file" id="cover">')}
 ${entry('motivation','What Excites You About This Role?','<textarea required></textarea>')}
 ${radios('availability','When can you start?',['2-4 weeks','1–2 weeks','Immediately'])}
 ${entry('currency','Salary currency','<select><option value="">Select</option><option>CAD</option><option>US Dollar (USD)</option></select>')}
 ${entry('salary','What are your salary expectations?','<input type="number" required>')}
 ${radios('sponsor','Do you now, or will you at any point in the future, require visa sponsorship to work in the United States?',['Yes','No'])}
 ${entry('office','In office/hybrid/remote preference','<fieldset><label><input type="checkbox">Willing to relocate to an office location</label><label><input type="checkbox">Remote</label><label><input type="checkbox">Hybrid- Irvine, CA</label></fieldset>')}
 <div class="ashby-survey-form-container">${radios('gender','Gender',['Male','Female'])}</div>
 </div>`;
 const application='https://jobs.ashbyhq.com/example/job-id/application?utm_source=fixture';
 const overview=application.replace('/application?', '?');
 const parent='https://careers.example.test/careers/?ashby_jid=job-id';
 const start=embedded?parent:process.env.EINER_ASHBY_DIRECT?application:overview;
 const suffix=embedded?'&embed=js':'';
 const detail=`<script type="application/ld+json">${JSON.stringify(posting)}</script>
  <a id="job-application-form" role="tab" href="${application+suffix}">Application</a>`;
 await job.route('**/*',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:r.request().url()===parent?
   `<iframe title="Ashby Job Board" src="${overview+suffix}"></iframe>`:r.request().url()===overview+suffix?detail:body}));
 await job.addInitScript(()=>document.addEventListener('DOMContentLoaded',()=>{
  if(!location.pathname.endsWith('/application'))return;
  const city=document.querySelector('[role=combobox]');
  city.oninput=()=>{
   const option=document.createElement('div');
   option.role='option';option.textContent='Seattle, Washington, United States';
   option.onclick=()=>{city.value=option.textContent;option.remove();};
   document.querySelector('#cities').replaceChildren(option);
  };
  document.querySelector('#_systemfield_resume').onchange=e=>document.querySelector('#filename').textContent=e.target.files[0].name;
 }));
 await job.goto(start);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane Test',phoneCountry:'US',phoneCountryCode:'+1',phone:'5125550100',linkedinUrl:'https://www.linkedin.com/in/einer-test-example/',location:'Seattle, WA',city:'Seattle',applicationAnswers:{sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'},email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async url=>(await chrome.tabs.query({url}))[0].id,start);
 await job.bringToFront();await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document.querySelector('#fill-profile')?.value==='jane'&&!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').disabled);
 assert.equal(job.url(),start);
 assert(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#submit-application').hidden));
 await ui.evaluate(()=>{const p=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));p.chrome.permissions.request=async()=>true;p.document.querySelector('#apply').click()});
 async function waitForApply(){
  let result;
  for(let i=0;i<100;i++){
   await job.waitForTimeout(150);
   result=await worker.evaluate(async id=>(await chrome.storage.session.get('tailor-result:'+id))['tailor-result:'+id],tabId);
   if(result&&result.status!=='running')break;
  }
  assert(result,'Apply did not start');
  assert.equal(result.status,'complete',result.message);
  return result;
 }
 const result=await waitForApply();
 assert.equal(job.url(),application);
 assert.equal(result.url,application);
 assert.equal(await job.locator('[data-field-path=_systemfield_name] input').inputValue(),'Jane Test');
 assert.equal(await job.locator('[data-field-path=website] input').inputValue(),'https://www.linkedin.com/in/einer-test-example/');
 assert.equal(await job.locator('input[type=email]').inputValue(),'existing@example.test');
 assert.equal(await job.locator('[role=combobox]').inputValue(),'Seattle, Washington, United States');
 assert.equal(await job.locator('input[name=availability]').nth(1).isChecked(),true);
 assert.equal(await job.locator('[data-field-path=currency] select').inputValue(),'US Dollar (USD)');
 assert.equal(await job.locator('input[type=number]').inputValue(),'250000');
 assert.deepEqual(await job.locator('[data-field-path=office] input').evaluateAll(nodes=>nodes.map(el=>el.checked)),[false,true,false]);
 assert.equal(await job.locator('input[name=communicationConsent]').isChecked(),false);
 assert.equal(await job.locator('input[name=sponsor]').last().isChecked(),true);
 assert.equal(await job.locator('input[name=gender]').first().isChecked(),true);
 assert.match(await job.locator('textarea').inputValue(),/reliable software/);
 assert.deepEqual(await job.locator('input[type=file]').evaluateAll(nodes=>nodes.map(el=>el.files.length)),[0,1,0]);
 // A restored draft may display the uploaded file without a native File object.
 await job.reload();
 await job.evaluate(()=>{
  document.querySelector('#filename').textContent='Restored.pdf';
  document.querySelector('[data-field-path=_systemfield_name] input').value='Saved name';
  document.querySelector('textarea').value='Existing written answer';
 });
 await worker.evaluate(tabId=>chrome.storage.session.remove('tailor-result:'+tabId),tabId);
 await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#apply').disabled),null,{polling:100});
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
 await waitForApply();
 assert.equal(await job.locator('#filename').textContent(),'Restored.pdf');
 assert.equal(await job.locator('textarea').inputValue(),'Existing written answer');
 assert.equal(await job.locator('[data-field-path=_systemfield_name] input').inputValue(),'Saved name');
 assert.equal(await job.locator('input[type=number]').inputValue(),'250000');
 assert.equal(await worker.evaluate(()=>globalThis.starts),1);
 console.log('PASS: Ashby Apply, location, profile, choices, compensation, draft and isolated resume selection.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
