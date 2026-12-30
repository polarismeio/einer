// Exercise the real Chrome scripting boundary with a simulated application and Astra.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');
manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');
manifest.host_permissions.push('https://www.comeet.com/*','https://www.comeet.co/*','https://www.taskade.com/*','https://careers.example.test/*','https://job-boards.greenhouse.io/*');
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/applications/extract-posting'){
   const {lines,pastedText}=JSON.parse(file);
   if(pastedText){
    if(Object.keys(JSON.parse(file)).length!==1)throw Error('Unexpected manual posting metadata');
    globalThis.pasteCapture=pastedText;
    if(!pastedText.startsWith('Platform Engineer'))throw Error('Include the job title.');
    return {title:'Platform Engineer',company:'Example Labs',description:pastedText,source:'manual:paste'};
   }
   if(file.includes('PRIVATE')||file.includes('First name')||lines.length!==2)throw Error('Unexpected page content');
   return {source:'page:astra',company:'Example',title:'Developer',description:lines[1]};
  }
  if(path==='/resume/tailor'){if(globalThis.failResume)throw Error('Missing template');globalThis.jobCapture=JSON.parse(file);return {id:'task',state:'complete'};}
  if(path==='/resume/tailor/download'&&JSON.parse(file).format==='docx'){
   if(JSON.parse(file).id!=='task')throw Error('Wrong task');
   return {profileId:'jane',templateDigest:'93eca6b91fa0d36128839e29d69e87eec8e1e6f8b539c3fd996f77639ab380e4',
    id:'pdf',name:'Jane Test.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    size:8,base64:btoa('PK'+String.fromCharCode(3,4)+'word')};
  }
  if(path==='/resume/tailor/download')return {...(globalThis.jobCapture?.localTemplate&&{profileId:'jane',templateDigest:'93eca6b91fa0d36128839e29d69e87eec8e1e6f8b539c3fd996f77639ab380e4'}),id:'pdf',reviewNote:'Verify before sending. Position 1, bullet 2 (playwright) · Check the outcome. Included - Python. Not demonstrated - Rust.',name:'Jane Test.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  if(path==='/applications/questions'){
   const {questions,description,resumeTaskId}=JSON.parse(file);
   if(questions[0].label==='Describe your testing approach'){
    if(questions.length!==1)return {answers:questions.map(()=> '')};
    globalThis.retryRequested=true;
    await new Promise(resolve=>setTimeout(resolve,500));
    return {answers:['I test the smallest change first.']};
   }
   if(questions.some(q=>q.label.includes('cover letter'))){
    if(!questions[0].label.includes('what you would build first')||resumeTaskId!==(globalThis.failResume?undefined:'task')||!description.includes('browser SDK')||questions[0].minimum!==100||questions[0].limit!==150)throw Error('Incorrect cover letter context');
    return {answers:['SDK '.repeat(120).trim()]};
   }
   if(description?.includes('Experience building APIs')&&resumeTaskId!=='task')throw Error('Missing resume context');
   if(!description||questions.some(q=>q.label.includes('*Required')))throw Error('Invalid questions');
   if(globalThis.pauseAnswers){
    await new Promise(resolve=>{globalThis.releaseAnswers=resolve;});
    globalThis.pauseAnswers=false;
   }else await new Promise(resolve=>setTimeout(resolve,350));
   return {answers:questions.map(q=>q.label.includes('project')?'I built translation checks.':'Draft for '+q.label)};
  }
  if(path==='/applications/form-answers'){
   const project=JSON.parse(file).fields.find(f=>f.label==="Tell us about a project you're proud of");
   if(project)return {aiFields:1,items:[{id:project.id,values:['I built translation checks.']}]};
   const {fields}=JSON.parse(file);
   if(fields.length!==1||fields[0].label!=='Primary tool')throw Error('Unexpected question');
   return {aiFields:1,items:[{id:fields[0].id,values:['Python']}]};
  }
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();
 const start='https://careers.example.test/candidate/#apply/job/123';
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<div><h2>You are applying for Principal - Architecture</h2><div><span>*Phone No:</span><div class="intl-tel-input"><div class="selected-flag" title="United States: +1"></div><input id="phone" type="tel" maxlength=10></div></div><div><span>*Email Id:</span><input type=email></div><label>Primary tool<input id="tool"></label><label>Website<input value="already entered"></label><label>I agree to terms<input type=checkbox required></label><button onclick="window.sent=true">Continue</button></div>'}));
 await job.goto(start);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane Test',phoneCountry:'US',phoneCountryCode:'+1',phone:'5125550100',linkedinUrl:'https://www.linkedin.com/in/einer-test-example/',location:'Seattle, WA, United States',city:'Seattle',addressLine:'100 Test Ave',postalCode:'02108',applicationAnswers:{sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'},email:'jane@example.test',education:[{institution:'Example University',degree:'BS',fieldOfStudy:'CS',startDate:'2012'}],workHistory:[{title:'Engineer',company:'Example Corp',description:'Built services.',endDate:'Present'},{title:'Developer',company:'Earlier Corp'}]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://careers.example.test/*'}))[0].id);
 await job.bringToFront();await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document.querySelector('#fill-profile')?.value==='jane'&&!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').disabled);
 assert.equal(job.url(),start);
 assert(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#submit-application').hidden));
 await ui.evaluate(()=>{const p=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));p.chrome.permissions.request=async()=>true;p.document.querySelector('#apply').click()});

 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#form-status').textContent.includes('AI checked 1 · 1 answered · 1 applied'));
 assert.deepEqual(await ui.evaluate(()=>[...chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelectorAll('#form-fields .field-state')].map(el=>el.textContent)),['✓','✓','✓','Existing','Needs review']);
 assert.equal(await job.inputValue('#tool'),'Python');
 console.log(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#form-status').textContent));
 assert.equal(await job.inputValue('#phone'),'5125550100');
 assert.equal(await job.inputValue('[type=email]'),'jane@example.test');
 assert.equal(await job.evaluate(()=>window.sent),undefined);
 // Changing a label after the scan must still invalidate the answer.
 const rejected=await worker.evaluate(async tabId=>{
  const target={tabId};
  const [snapshot]=await chrome.scripting.executeScript({target,func:()=>{
   const el=document.getElementById('tool');
   el.value='';
   const field=globalThis.einerControls.scan(true)[0];
   el.parentNode.firstChild.textContent='Other question';
   return field;
  }});
  const [result]=await chrome.scripting.executeScript({target,args:[snapshot.result],func:field=>globalThis.einerControls.fill(true,field,['Wrong'])});
  return result.result;
 },tabId);
 assert.equal(rejected,false);
 assert.equal(await job.inputValue('#tool'),'');
 // Use the real drop handler and IndexedDB in the panel, then read the result from another extension view.
 const templateAction=async (action,name,content)=>ui.evaluate(([action,name,content])=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  const box=panel.document.querySelector('.profile-template');
  if(action==='remove')return box.querySelector('.template-remove').click();
  const files=new panel.DataTransfer();
  files.items.add(new panel.File([content],name));
  if(action==='drop')box.querySelector('.template-drop').dispatchEvent(new panel.DragEvent('drop',{dataTransfer:files}));
  else{
   const picker=box.querySelector('input');
   picker.files=files.files;
   picker.dispatchEvent(new panel.Event('change'));
  }
 },[action,name,content]);
 const templateStatus=text=>ui.waitForFunction(text=>{
  const box=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('.profile-template');
  return box?.querySelector('.template-drop:enabled')&&box.textContent.includes(text);
 },text);
 await templateStatus('Add template');
 await templateAction('drop','Jane.pdf','%PDF-template');
 await templateStatus('Jane.pdf');
 await templateAction('pick','Broken.docx','not a document');
 await templateStatus('doesn’t match');
 await templateStatus('Jane.pdf');
 await templateAction('pick','Jane.docx','PK\x03\x04template');
 await templateStatus('Jane.docx');
 assert.deepEqual(await ui.evaluate(async()=>{
  const {profileTemplate}=await import('/profile-template.js');
  const saved=await profileTemplate('qa@example.test','jane');
  return [saved.name,!!await profileTemplate('another@example.test','jane')];
 }),['Jane.docx',false]);
 // Manual generation requires neither an application form nor a mail client.
 await job.unrouteAll();
 const emailPage=process.env.EINER_EMAIL_LAYOUT?await readFile(process.env.EINER_EMAIL_LAYOUT,'utf8'):`
  <script type="application/ld+json">{"@graph":[{"@type":"Organization","@id":"#org","name":"Taskade"},{"@type":"JobPosting","title":"AI Forward Deployed Engineer","hiringOrganization":{"@id":"#org"},"description":"${'Build and maintain customer workflows. '.repeat(5)}"}]}</script>
  <h1>AI Forward Deployed Engineer</h1><a href="mailto:jobs@example.test">Apply by email</a>`;
 await job.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body:emailPage}):r.abort());
 await job.goto('https://www.taskade.com/jobs/ai-forward-deployed-engineer');
 await job.evaluate(()=>{document.addEventListener('click',e=>{window.clicked=true;e.preventDefault()})});
 const manualReady=()=>ui.waitForFunction(()=>{
  const doc=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document;
  return doc?.querySelector('#form-status').textContent.includes('On a company application form')&&
   !!doc.querySelector('#generate-resume:enabled')&&doc.querySelector('#fill-profile').value==='jane';
 });
 await manualReady();
 await ui.evaluate(()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  panel.chrome.permissions.request=async()=>false;
  panel.document.querySelector('#generate-resume').click();
 });
 const manualStatus=async text=>ui.waitForFunction(text=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#resume-status').textContent.includes(text),text).catch(async()=>{
  throw Error(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#resume-status').textContent));
 });
 await manualStatus('Allow downloads');
 await manualReady();
 await ui.evaluate(()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  panel.chrome.permissions.request=async()=>true;
  // Playwright saves downloads under UUIDs. Check the requested path and actual bytes separately.
  const download=panel.chrome.downloads.download.bind(panel.chrome.downloads);
  panel.chrome.downloads.download=async options=>{
   panel.requestedName=options.filename;
   panel.chrome.downloads.download=download;
   return download(options);
  };
  const button=panel.document.querySelector('#generate-resume');
  button.click();
  if(!button.disabled||!panel.document.querySelector('#apply').disabled)throw Error('Concurrent generation allowed');
 });
 await manualStatus('Downloaded ');
 const saved=await ui.evaluate(()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  return {requested:panel.requestedName,actual:panel.document.querySelector('#resume-status').firstChild.textContent.slice('Downloaded '.length)};
 });
 assert.equal(saved.requested,'Einer/Jane Test/Taskade-AI Forward Deployed Engineer/Jane Test.pdf');
 assert.match(saved.actual,/^[a-z0-9-]+$/i);
 const manual=await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture);
 assert.equal(manual.title,'AI Forward Deployed Engineer');
 assert.equal(manual.company,'Taskade');
 assert.equal(manual.url,job.url());
 assert.equal(manual.profileId,'jane');
 assert.equal(atob(manual.localTemplate),'PK\x03\x04template');
 await ui.evaluate(()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  const download=panel.chrome.downloads.download.bind(panel.chrome.downloads);
  panel.chrome.downloads.download=async options=>{
   panel.wordPath=options.filename;
   panel.chrome.downloads.download=download;
   return download(options);
  };
  panel.document.querySelector('#download-docx').click();
 });
 await manualStatus('DOCX saved');
 assert.equal(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).wordPath),
  'Einer/Jane Test/Taskade-AI Forward Deployed Engineer/Jane Test.docx');
 await templateAction('remove');
 await templateStatus('Template removed.');
 console.log('Profile drop, replacement, isolation, manual generation and template removal passed.');
 assert(manual.description.length>(process.env.EINER_EMAIL_LAYOUT?2000:100));
 assert.equal(await job.evaluate(()=>window.clicked),undefined);
 assert.equal(await readFile(temp+'/downloads/'+saved.actual,'utf8'),'%PDF-fixture');
 console.log('Email-only posting, download permission, profile PDF and no mail or form actions passed.');
 // An unreadable posting can be replaced by a paste without interacting with the page.
 await job.unrouteAll();
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<main>Content unavailable</main>'}));
 await job.goto('https://careers.example.test/jobs/anonymous?utm_source=test');
 await manualReady();
 const generateFromPanel=async value=>{
  await manualReady();
  await ui.evaluate(value=>{
   const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
   const doc=panel.document;
   if(value!==undefined)doc.querySelector('#job-description').value=value;
   doc.querySelector('#generate-resume').click();
  },value);
 };
 const pasteState=()=>ui.evaluate(()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  const doc=panel.document, area=doc.querySelector('#job-description');
  return {hidden:doc.querySelector('#manual-posting').hidden,value:area.value,
   above:area.getBoundingClientRect().bottom<=doc.querySelector('#generate-resume').getBoundingClientRect().top,
   sent:panel.pasteCapture};
 });
 const showPaste=async()=>{
  await generateFromPanel();
  await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#manual-posting:not([hidden])'));
 };
 await showPaste();
 assert.deepEqual(await pasteState(),{hidden:false,value:'',above:true,sent:undefined});
 await generateFromPanel('Short');
 await manualStatus('at least 100 characters');
 assert.equal((await pasteState()).sent,undefined);
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#cancel-posting').click());
 assert.equal((await pasteState()).value,'');
 assert.equal((await pasteState()).hidden,true);
 await showPaste();
 await generateFromPanel('Leave this draft behind');
 await manualStatus('at least 100 characters');
 await job.goto('https://careers.example.test/jobs/another?utm_source=test');
 await manualReady();
 assert.equal((await pasteState()).value,'');
 assert.equal((await pasteState()).hidden,true);
 await showPaste();
 const duties='Build and maintain our cloud platform. Support the production teams and improve deployment reliability. Monitor service health.';
 await generateFromPanel(duties);
 await manualStatus('Include the job title.');
 assert.equal((await pasteState()).value,duties);
 const pasted='Platform Engineer at Example Labs\n'+duties;
 await generateFromPanel(pasted);
 await manualStatus('Downloaded ');
 const pastedJob=await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture);
 assert.deepEqual([pastedJob.title,pastedJob.company,pastedJob.description,pastedJob.profileId,pastedJob.source,pastedJob.url],
  ['Platform Engineer','Example Labs',pasted,'jane','manual:paste','https://careers.example.test/jobs/another']);
 const afterPaste=await pasteState();
 assert(afterPaste.hidden&&!afterPaste.value&&afterPaste.sent===pasted);
 console.log('Manual posting fallback, cancellation, retry and PDF download passed.');
 // A custom careers page like Better I18N, with a hidden CV picker behind a drop zone.
 const html=process.env.EINER_CV_HTML?await readFile(process.env.EINER_CV_HTML,'utf8'):`
  <script type="application/ld+json">{"@type":"JobPosting","title":"Senior Full-Stack Engineer","hiringOrganization":{"name":"Better I18N"}}</script>
  <section aria-labelledby="role-title"><h2 id="role-title">About the role</h2>${'Build reliable systems. '.repeat(10)}</section>
  <form><label>Email<input type=email></label><label for=cv>Resume</label>
   <div role=button><input id=cv type=file accept=".pdf,.doc,.docx" class=hidden name=cv>
    <p>Drop file or click to upload</p><p>PDF, DOCX — max 5MB</p></div>
   <label>Tell us about a project you're proud of<textarea name=message placeholder="What excites you about this role? Share links to projects, GitHub, portfolio..."></textarea></label>
   <label>Cover Letter<input type=file name=cover></label></form>`;
 await job.unrouteAll();
 await job.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',
  headers:{'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'"},body:'<style>.hidden{display:none}</style>'+html}):r.abort());
 await job.goto('https://careers.example.test/en/careers/fullstack/');
 await job.evaluate(()=>{
  window.changes=0;
  document.querySelector('[name=cv]').onchange=()=>window.changes++;
  document.addEventListener('submit',e=>{e.preventDefault();window.submitted=true;});
 });
 const apply=()=>ui.waitForFunction(()=>{
  const button=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply:enabled');
  if(!button)return false;
  button.click();return true;
 });
 const until=async msg=>{
  try{await ui.waitForFunction(msg=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#form-status').textContent.includes(msg),msg);}
  catch{throw Error(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#form-status').textContent));}
 };
 await until('On a company application form');
 await apply();
 await until('PDF selected');
 assert.equal(await job.inputValue('textarea[name=message]'),'I built translation checks.');
 assert.equal(await job.evaluate(()=>document.querySelector('[name=cv]').files[0]?.name),'Jane Test.pdf');
 assert.equal(await job.evaluate(()=>[...document.querySelectorAll('input[type=file]')].filter(el=>el.files.length).length),1);
 const captured=await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture);
 assert.equal(captured.localTemplate,undefined);
 assert.equal(captured.company,'Better I18N');
 assert.equal(captured.source,'page:section[aria-labelledby="role-title"]');
 await apply();
 await until('Existing résumé kept');
 assert.equal(await job.evaluate(()=>window.changes),1);
 assert.equal(await job.evaluate(()=>window.submitted),undefined);
 await job.evaluate(()=>{
  const el=document.querySelector('[name=cv]');
  el.value='';
  el.accept='.docx';
 });
 const picker=()=>worker.evaluate(async tabId=>(await chrome.scripting.executeScript({target:{tabId},func:()=>globalThis.einerControls.resumeScan()}))[0].result.fields,tabId);
 assert.equal((await picker())[0].ready,false);
 await job.evaluate(()=>{
  const el=document.querySelector('[name=cv]');
  el.accept='.pdf';
  el.insertAdjacentHTML('afterend','<label>Resume<input type=file></label>');
 });
 assert.equal((await picker()).length,2);
 await apply();
 await until('Check the résumé upload manually');
 assert.equal(await job.evaluate(()=>window.changes),1);
 console.log('Side panel and hidden CV upload passed');
 // Reusable form pattern: accessible label suffixes and a replaced picker with a delayed preview.
 const labels=['Where are you based? (Country/City)','Please share a link to your Github, Portfolio, LinkedIn or similar',
   'Why would you like to work at Example?', 'Please tell us about your experience in modern backend technologies and Node.js specifically',
   'Tell us about a technical challenge you faced and how you overcame it','First name','Last name','Email'];
 const sample=process.env.EINER_FORM_HTML?await readFile(process.env.EINER_FORM_HTML,'utf8'):`
 <h1>Developer at Example</h1><div>Experience building APIs. ${'Build APIs. '.repeat(15)}</div>
 <aside>Applying as PRIVATE</aside><div hidden>PRIVATE</div>
 <form id=application>${labels.map((text,i)=>'<label>'+text+'<sup>*</sup><span>Required</span>'+(i>=2&&i<5?'<textarea></textarea>':i===7?'<input type=email>':'<input>')+'</label>').join('')}
 <div id=upload_resume_field><label>Upload CV</label><div class=dz-message>Drop your file</div></div>
 <label>I agree to the privacy policy<input type=checkbox required></label></form>`;
 await job.unrouteAll();
 await job.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html',
  headers:{'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'"},body:sample}):r.abort());
 await job.goto('https://careers.example.test/jobs/developer');
 await job.evaluate(()=>{
  const box=document.querySelector('#upload_resume_field');
  const picker=document.createElement('input');
  picker.type='file';picker.setAttribute('aria-label','Drop your file or upload, Upload CV');
  box.querySelector('.dz-message').append(picker);
  picker.onchange=()=>{
   const name=picker.files[0].name;
   picker.remove();
   setTimeout(()=>{box.insertAdjacentHTML('beforeend','<div class="dz-success"><span data-dz-name>'+name+'</span></div>');},700);
  };
  window.values=()=>[...box.closest('form').querySelectorAll('input[type=text]:enabled,input:not([type]),textarea,input[type=email]')].map(x=>x.value);
 });
 await until('On a company application form');
 // Hold the mock response until the pre-fill assertion runs, even on slow CI hosts.
 await ui.evaluate(()=>{chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).pauseAnswers=true;});
 await apply();
 await ui.waitForFunction(()=>!!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).releaseAnswers);
 assert((await job.evaluate(()=>window.values())).every(v=>!v));
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).releaseAnswers());
 await until('Resume attached');
 const values=await job.evaluate(()=>window.values());
 assert.deepEqual(values.slice(0,2),['Seattle, WA, United States','https://www.linkedin.com/in/einer-test-example/']);
 assert.equal(values.slice(2,5).filter(v=>v.startsWith('Draft for')).length,3);
 assert.deepEqual(values.slice(5,8),['Jane','Test','jane@example.test']);
 if(!process.env.EINER_FORM_HTML)assert.equal(await job.locator('form input[type=checkbox]:checked').count(),1);
 console.log('Plan before fill, saved fields, written answers and delayed upload preview passed');
 // Separate job page, anonymous picker and a standalone label with a sibling button.
 const replay=process.env.EINER_LINKED_HTML;
 const path=replay?'/job/9031845c-9a27-4d5c-b050-287bc462b60c':'/jobs/123';
 const application=replay?await readFile(replay,'utf8'):`
  <a href="${path}">Back</a><h1>Apply: Developer</h1>
  <form id="application"><label>Name<input></label>
   <div><label>Resume / CV <span>*</span></label>
   <div><input type=file class=hidden accept=".pdf"><button type=button>Upload PDF (max 10MB)</button></div></div>
   <div><label>Cover letter</label><div><input type=file class=hidden><button type=button>Upload PDF</button></div></div>
  </form>`;
 const details=replay?await readFile(process.env.EINER_DETAILS_HTML,'utf8'):`
  <script type="application/ld+json">{"@type":"JobPosting","title":"Developer","hiringOrganization":{"name":"Example"}}</script>
  <article><div class="prose">${'Develop software. '.repeat(20)}</div></article>`;
 await job.unrouteAll();
 const reads=[];
 await job.route('**/*',r=>{
  if(r.request().isNavigationRequest())return r.fulfill({contentType:'text/html',
   headers:{'content-security-policy':"default-src 'none'; connect-src 'self'; style-src 'unsafe-inline'"},
   body:'<style>.hidden{display:none}</style>'+application});
  if(r.request().url()==='https://careers.example.test'+path){
   reads.push(r.request().headers());
   return r.fulfill({contentType:'text/html',body:details.replaceAll('https://jobs.techtree.dev','https://careers.example.test')});
  }
  return r.abort();
 });
 await job.goto('https://careers.example.test'+path+'/apply?ref=example');
 await until('On a company application form');
 await apply();
 await until('PDF selected');
 assert.equal(reads.length,1);
 assert(!reads[0].referer&&!reads[0].cookie);
 assert.deepEqual(await job.locator('input[type=file]').evaluateAll(nodes=>nodes.flatMap(el=>[...el.files].map(f=>f.name))),['Jane Test.pdf']);
 const linked=await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture);
 assert.equal(linked.source,'page:article .prose');
 assert(!linked.url.includes('?'));
 assert(linked.description.length>100);
 await job.evaluate(()=>document.querySelector('h1').textContent='Apply: Another job');
 assert.equal(await worker.evaluate(async tabId=>(await chrome.scripting.executeScript({target:{tabId},func:()=>{
  try{globalThis.einerJobDescription.capture();return true;}catch{return false;}
 }}))[0].result,tabId),false);
 console.log('Anonymous CV picker, linked description and changed job rejection passed.');
 // Split posting with no colon after "Apply for" and a hidden file input named only by its button.
 await job.unrouteAll();
 const roleURL='https://careers.example.test/careers/sdk-engineer';
 const form=`<a href="/careers/sdk-engineer">SDK Engineer</a><h1>Apply for SDK Engineer</h1>
 <form><label>First name<input></label><label>Last name<input></label>
 <div><span id="application-resume-label">Resume</span><div><button type="button" aria-label="Resume: Choose a file">Choose a file</button>
 <span>or drop it here</span><input hidden type="file" accept="application/pdf,.pdf" tabindex="-1" aria-hidden="true"></div></div>
 <label>Cover letter (optional)<textarea placeholder="Why this role, and what you would build first"></textarea></label>
 <label>Which time zone do you work from?<input id=zone required type=text></label>
 <label><input id=consent type=checkbox style="opacity:0"><span>I agree that Example SDK stores my application for its hiring in the way that the <a href="/privacy">privacy notice</a> describes.</span></label>
 <label><input id=marketing type=checkbox>I agree to the privacy policy and marketing emails</label></form>`;
 const posting={'@type':'JobPosting',url:roleURL,title:'SDK Engineer',hiringOrganization:{name:'Example SDK'},description:'Develop a browser SDK. '.repeat(12)};
 await job.route('**/*',r=>{
  const url=r.request().url();
  if(url!==roleURL&&url.split('?')[0]!==roleURL+'/apply')return r.abort();
  return r.fulfill({contentType:'text/html',body:url===roleURL?'<script type="application/ld+json">'+JSON.stringify({'@graph':[posting]})+'</script>':form});
 });
 await job.goto(roleURL+'/apply');
 await job.evaluate(()=>{
  const file=document.querySelector('input[type=file]');
  file.onchange=()=>{
   const name=file.files[0].name,box=file.parentElement;
   file.value='';
   box.replaceChildren(file);
   box.insertAdjacentHTML('afterbegin','<p role=status>Uploading '+name+'</p>');
   setTimeout(()=>box.firstChild.outerHTML='<div><p>'+name+' <span>42 KB</span></p><button type=button>Replace</button><button type=button>Remove</button></div>',900);
  };
 });
 await until('On a company application form');
 await apply();
 await until('Resume attached');
 assert(await job.locator('#consent').isChecked());
 assert(!await job.locator('#marketing').isChecked());
 assert.equal(await job.locator('form p').innerText(),'Jane Test.pdf 42 KB');
 const checks=await ui.evaluate(()=>[...chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelectorAll('#form-fields .field-state')].map(el=>el.textContent));
 assert.deepEqual(checks,['✓','✓','✓','✓','✓','Needs review','✓']);
 assert.equal(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture.title),'SDK Engineer');
 assert.equal(await job.locator('textarea').inputValue(),'SDK '.repeat(120).trim());
 assert.match(await job.locator('#zone').inputValue(),/^GMT-[78]$/);
 const rescan=await worker.evaluate(async tabId=>(await chrome.scripting.executeScript({target:{tabId},
  func:()=>globalThis.einerControls.resumeScan()}))[0].result,tabId);
 assert.equal(rescan.fields.length,1);
 assert(rescan.attached&&!rescan.fields[0].ready);
 // A second run with the same field wording and no usable resume task.
 await ui.evaluate(async()=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  panel.failResume=true;
  const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});
  await new Promise(resolve=>{
   const tx=db.transaction('profiles','readwrite');
   const store=tx.objectStore('profiles'),read=store.get('jane');
   read.onsuccess=()=>store.put({...read.result,city:'Hanoi',location:'Hanoi Capital Region',
    workHistory:Array.from({length:4},(_,i)=>({title:'Engineer',company:'Example '+i,description:''}))});
   tx.oncomplete=resolve;
  });
  db.close();
 });
 await job.goto(roleURL+'/apply?run=2');
 await until('On a company application form');
 await apply();
 await until('Missing template');
 assert.equal(await job.locator('#zone').inputValue(),'GMT+7');
 assert(await job.locator('#consent').isChecked());
 assert.equal(await job.locator('textarea').inputValue(),'SDK '.repeat(120).trim());
 assert.equal(await job.locator('input[type=file]').evaluate(el=>el.files.length),0);
 console.log('Hanoi, privacy and independent letter after resume failure passed.');
 console.log('Linked SDK posting, plain Apply for heading and labelled upload button passed.');
 // Retry one of two identically labelled fields, leaving the other and the PDF alone.
 await job.unrouteAll();
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
  <script type="application/ld+json">${JSON.stringify(posting)}</script>
  <form id="application"><label>Email<input type=email value="jane@example.test"></label>
  <label>Resume<input type=file></label><label>Describe your testing approach<textarea required></textarea></label>
  <label>Describe your testing approach<textarea required></textarea></label></form>`}));
 await job.goto(roleURL+'/retry');
 await job.locator('input[type=file]').setInputFiles({name:'Existing.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-example')});
 await until('On a company application form');
 await apply();
 await until('2 required fields need review');
 const retry=index=>ui.evaluate(index=>{
  const panel=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));
  panel.retryRequested=false;
  panel.document.querySelectorAll('.answer-one')[index].click();
 },index);
 const result=()=>ui.evaluate(()=>[...chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelectorAll('.form-field')].map(el=>el.innerText));
 const waitIdle=()=>ui.waitForFunction(()=>!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').disabled);
 await retry(1);
 await waitIdle();
 assert.equal(await job.locator('textarea').first().inputValue(),'');
 assert.equal(await job.locator('textarea').last().inputValue(),'I test the smallest change first.');
 assert.match((await result())[2],/✓[\s\S]*I test the smallest change first/);
 await job.locator('textarea').first().evaluate(el=>el.addEventListener('input',()=>el.value='',{once:true}));
 await retry(0);
 await waitIdle();
 assert.match((await result())[1],/I test the smallest change first[\s\S]*did not accept/);
 assert.equal(await job.locator('textarea').first().inputValue(),'');
 await retry(0);
 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).retryRequested);
 await job.locator('textarea').first().fill('My manual answer');
 await waitIdle();
 assert.equal(await job.locator('textarea').first().inputValue(),'My manual answer');
 assert.equal(await job.locator('input[type=file]').evaluate(el=>el.files[0].name),'Existing.pdf');
 await job.locator('textarea').last().fill('');
 await ui.waitForFunction(()=>!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelectorAll('.form-field')[2].querySelector('.success'));
 console.log('Single question, duplicate labels, rejected draft and concurrent editing passed.');
 // A hosted form uses platform IDs, distinct from the shared scanner IDs.
 await job.unrouteAll();
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body:`
  <script type="application/ld+json">${JSON.stringify(posting)}</script>
  <form id="application-form"><label>First name<input id=first_name value="Jane"></label>
  <label>Describe your testing approach<textarea required></textarea></label></form>`}));
 await job.goto('https://job-boards.greenhouse.io/example/jobs/123');
 await ui.waitForFunction(()=>{
  const d=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document;
  return d.querySelectorAll('.form-field').length===2&&d.querySelector('.answer-one:enabled');
 });
 await retry(0);
 await waitIdle();
 assert.equal(await job.locator('textarea').inputValue(),'I test the smallest change first.');
 assert.match((await result())[1],/✓[\s\S]*I test the smallest change first/);
 assert.equal(await job.locator('#first_name').inputValue(),'Jane');
 console.log('Hosted application question retry passed.');
 // A job and a separate HTTPS application share a tab, alongside an unrelated widget.
 const jobUrl='https://www.comeet.com/jobs/metalbear/8A.002/backend-software-engineer-rust-fully-remote/1C.176';
 const formUrl='https://www.comeet.co/jobs/8A.002/1C.176/apply';
 const parentPage=process.env.EINER_PARENT_HTML?await readFile(process.env.EINER_PARENT_HTML,'utf8'):`
 <title>Rust Developer at MetalBear</title><h1 data-qa="positionTitle"><span>Rust Developer</span></h1>
 <div data-qa="positionDescription">${'Build distributed developer tools. '.repeat(6)}</div>
 <div data-qa="positionRequirements">Experience with Rust</div>
 <iframe title="Job Application form" src="${formUrl}"></iframe>
 <iframe src="${formUrl.replace('/apply','/social')}"></iframe>`;
 const childPage=process.env.EINER_CHILD_HTML?await readFile(process.env.EINER_CHILD_HTML,'utf8'):`
 <form id=applyForm><label>First name *<input id=inputFirstName></label>
 <label>Last name *<input id=inputLastName></label><label>Email *<input type=email id=inputEmail></label>
 <label>Phone *<input type=tel></label><label>Resume *<input type=file id=cv></label>
 <label>Cover Letter<input type=file id=coverLetter></label><label>Portfolio<input type=file id=portfolio></label>
 <button type=submit>Submit Application</button></form>`;
 await job.unrouteAll();
 await job.route('**/*',r=>{
  const link=r.request().url();
  const body=link===jobUrl?parentPage:link===formUrl?childPage:link.endsWith('/social')?'<form id=apply><label>Email<input type=email></label></form>':'';
  return body?r.fulfill({contentType:'text/html; charset=utf-8',body:'<style>.ng-hide{display:none!important}</style>'+body}):r.abort();
 });
 await job.goto(jobUrl);
 const child=job.frame({url:formUrl});
 await child.evaluate(()=>document.addEventListener('submit',e=>{e.preventDefault();window.submitted=true}));
 await ui.evaluate(()=>{chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).failResume=false;});
 await until('embedded form on www.comeet.co');
 await apply();
 await until('for MetalBear —');
 await waitIdle();
 assert.equal(await child.inputValue('#inputFirstName'),'Jane');
 assert.equal(await child.inputValue('#inputLastName'),'Test');
 assert.equal(await child.inputValue('#inputEmail'),'jane@example.test');
 assert(await child.inputValue('input[type=tel]'));
 assert.deepEqual(await child.evaluate(()=>['cv','coverLetter','portfolio'].map(id=>document.getElementById(id).files.length)),[1,0,0]);
 assert.equal(await child.evaluate(()=>window.submitted),undefined);
 assert.equal(await job.frame({url:/\/social$/}).inputValue('input'),'');
 const capturedParent=await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).jobCapture);
 assert.equal(capturedParent.url,jobUrl);
 assert.equal(capturedParent.company,'MetalBear');
 assert.match(capturedParent.description,/Rust/i);
 console.log('Cross-origin application, parent job, isolated PDF, unrelated widget and no submit passed.');
 // Exercise a different host with an unrecognized path and a descriptive iframe title.
 const board='https://careers.example.test/jobs/other';
 const generic='https://www.comeet.co/positions/opaque';
 await job.unrouteAll();
 await job.route('**/*',r=>{
  const link=r.request().url();
  if(link===board)return r.fulfill({contentType:'text/html',body:`
    <script type="application/ld+json">{"@type":"JobPosting","title":"Engineer","hiringOrganization":{"name":"Other"},"description":"${'Maintain distributed systems. '.repeat(7)}"}</script>
    <iframe hidden title="Application form" src="${generic}/hidden"></iframe>
    <iframe title="Application form" src="${generic}"></iframe>`});
  if(link.startsWith(generic))return r.fulfill({contentType:'text/html',body:'<form id=application><label>First name<input></label><label>Email<input type=email></label></form>'});
  return r.abort();
 });
 await job.goto(board);
 await until('embedded form on www.comeet.co');
 await apply();
 await until('Profile filled 2');
 assert.equal(await job.frame({url:generic}).inputValue('input[type=email]'),'jane@example.test');
 assert.equal(await job.frame({url:generic+'/hidden'}).inputValue('input[type=email]'),'');
 await job.evaluate(()=>document.querySelector('iframe[hidden]').hidden=false);
 await until('Multiple application frames');
 console.log('Generic frame, hidden sibling exclusion and ambiguous destination rejection passed.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
