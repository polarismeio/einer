// Greenhouse custom questions with fully simulated Astra responses.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'winter@astra.ai',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'winter@astra.ai'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume/choose-folder')return {url:'https://accounts.google.com/o/oauth2/v2/auth?allow_folder_selection=true'};
  if(path==='/drive/resume')return {connected:true,file:{id:'template',name:'template.docs',mimeType:'application/vnd.google-apps.document'}};
  if(path==='/applications/map-questions'){
   const {labels}=JSON.parse(file);
   if(!globalThis.releaseLabels)await new Promise(r=>globalThis.releaseLabels=r);
   return {keys:labels.map(label=>label.includes('annual earnings')?'compensation':'manual')};
  }
  if(path==='/applications/compensation'){globalThis.payCalls=(globalThis.payCalls||0)+1;return {midpoint:150000};}
  if(path==='/applications/preferences')return {gender:'Woman',orientation:'Decline',race:'East Asian',veteran:'No',disability:'Yes',sponsorship:'No'};
  if(path==='/applications/questions'){await new Promise(r=>globalThis.releaseDraft=r);globalThis.asked=JSON.parse(file).questions;return {answers:['I built Python APIs.']};}
  if(path==='/resume/tailor')return {id:'task',state:'complete'};
  if(path==='/resume/tailor/download')return {id:'pdf',name:'Jane.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 await c.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:'<title>Engineer at Example Robotics</title><h1>Engineer at Example Robotics</h1><div class="job__description">Build Python APIs with FastAPI and MongoDB. Work with a team of engineers on reliable services and maintain production infrastructure on AWS.</div><form id="application-form"><label>First name<input id="first_name"></label><label for="resume">Resume/CV</label><input id="resume" type="file"><label for="cover">Cover letter</label><input id="cover" type="file"><button>Submit</button></form>'}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane',location:'Austin, TX',city:'Austin',applicationAnswers:{contractNA:'N/A',workAuthorization:'Yes',citizenship:'No',sponsorship:'Yes',residencyState:'CA'},email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'}))[0].id);
 await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},files:['application-options.js','greenhouse-form.js']}),tabId);
 const [snapshot]=await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>einerGreenhouse.scan()}),tabId);
 const message={type:'einer-tailored-apply',tabId,documentId:snapshot.documentId,frameId:0,topUrl:job.url(),url:job.url(),profileId:'jane',request:{url:job.url(),documentKey:snapshot.result.documentKey,owner:'jane',values:{'firstName:0':{value:'Jane'}},count:0}};
 const preview=await ui.evaluate(async()=>{
  const {fieldValue}=await import('./autofill.js');
  return fieldValue({city:'Austin',location:'Austin, TX'},{kind:'',label:'Location (City)'}).value;
 });
 assert.equal(preview,'Austin');
 await job.bringToFront();
 await job.evaluate(()=>{
  const form=document.querySelector('form');
  form.insertAdjacentHTML('beforeend',`
   <div class="select">
    <label>If selected for this role, will you require sponsorship in order to be employed? *</label>
    <div class="select-shell"><div class="select__control"><input id="sponsor" aria-required="true" readonly aria-label="Select..." role="combobox" aria-controls="sponsor-choices"><button type="button" aria-label="Toggle flyout">Open</button></div></div>
   </div>
   <label for="city">City</label><input id="city">
   <div class="select"><label for="location-city">Location (City)</label><div class="select-shell">
    <input id="location-city" role="combobox" aria-controls="suggestions"><div id="suggestions"></div>
   </div></div>
   <label for="trans">Do you identify as transgender?</label><select id="trans"><option value="">Select</option><option>No</option><option>Yes</option></select>
   <fieldset><legend>Are you located within the United States of America?</legend>
   <label><input type="radio" name="usa" value="Y">Yes</label><label><input type="radio" name="usa" value="N">No</label></fieldset>
   <div style="height:1200px"></div><label for="gender">Gender identity</label>
   <div class="select-shell"><input id="gender" role="combobox" aria-controls="choices"><div id="choices"></div></div>
   <fieldset><legend>How would you describe your racial identity?</legend><label><input type="checkbox" id="race">East Asian</label>
   <label><input type="checkbox" id="other">Other</label></fieldset>
   <label for="orientation">Sexual orientation</label><select id="orientation"><option value="">Select</option><option>I don't wish to answer</option></select>
   <label for="disability">Do you have a disability?</label><select id="disability"><option value="">Select</option><option>Yes</option><option>No</option></select>
   <label for="veteran">Protected veteran status</label><select id="veteran"><option value="">Select</option><option>No, I am not a veteran or active member</option></select>
   <label for="state">In which state do you hold permanent residency?*</label>
   <select required id="state"><option value="">Select...</option><option>TX</option><option>CA</option></select>
   <div class="select"><label for="state-combo">State of permanent residence*</label>
    <div class="select-shell"><input role="combobox" id="state-combo" aria-controls="state-options"><div id="state-options"></div></div>
   </div>
   <div class="input-wrapper"><label for="contract">Are you currently employed by Example Robotics in a contracted capacity? If so, please list current role.<span aria-hidden="true">*</span></label><input id="contract" type="text" aria-required="true" maxlength="255"></div>
   <label for="contract-title">Are you currently a contractor at Example Robotics? If yes, please specify your current role.</label><textarea required id="contract-title"></textarea>
   <label for="essay">Describe your experience with Python (100 words)</label><textarea id="essay" required></textarea>
   <label for="existing">Why this company?</label><textarea id="existing" required>Manual response</textarea>
   <label for="auth">Are you legally authorized to work without sponsorship?</label><input id="auth" type="text" required>
   <label for="hispanic">Are you Hispanic/Latino?*</label><select id="hispanic"><option value="">Select</option><option>Yes</option><option>No</option></select>
   <label for="referral">Who referred you?</label><input id="referral">
   <label for="currency">Preferred currency</label><select id="currency"><option value="">Select</option><option>EUR</option><option>USD - United States Dollar</option></select>
   <label for="start">What is your availability to start?</label><select id="start"><option value="">Select</option><option>Available Immediately</option><option>1-2 weeks</option><option>2-4 weeks</option></select>
   <label for="pay-band">Expected annual salary</label><select id="pay-band"><option value="">Select</option><option>$100k-$125k</option><option>$140k-$160k</option></select>
   <div class="select"><label for="person">To conform to U.S. Government space technology export regulations, including the International Traffic in Arms Regulations (ITAR), in order to be eligible for this role you must be a U.S. person, defined as a U.S. citizen, lawful permanent resident of the U.S. (i.e., current Green Card holder), or protected individual as defined by 8 U.S.C. 1324b(a)(3). Please consult with a knowledgeable advisor if you are unsure whether you are a U.S. person. Are you a U.S. person?*</label>
   <div class="select-shell"><input id="person" role="combobox" aria-required="true" aria-controls="person-options"><div id="person-options"></div></div></div>
   <label for="work-auth">Are you authorized to work lawfully in the United States for Stoke Space?*</label>
   <select required id="work-auth"><option value="">Select</option><option>No</option><option>Yes</option></select>
   <label for="citizen">Are you a U.S. citizen?</label><select id="citizen"><option value="">Select</option><option>Yes</option><option>No</option></select>
   <label for="earnings">What level of annual earnings would you seek?</label><input id="earnings">
   <label for="pay">What are your compensation expectations for this role?</label><input id="pay" type="number" required>
  `);
  window.visibleFocus=[];
  form.addEventListener('focusin',event=>{
   const rect=event.target.getBoundingClientRect();
   if(rect.top>=0&&rect.bottom<=innerHeight)window.visibleFocus.push(event.target.id);
  });
  const person=document.querySelector('#person');
  person.onkeydown=()=>{
   const list=document.querySelector('#person-options');
   list.innerHTML='<div role="option">No</div><div role="option">Yes</div>';
   list.onclick=e=>{const answer=e.target.textContent;list.innerHTML='<div class="select__single-value"></div>';list.firstChild.textContent=answer;};
  };
  const sponsor=document.querySelector('#sponsor');
  sponsor.onkeydown=event=>{
   if(event.key!=='ArrowDown'||!event.isTrusted)return;
   sponsor.focus();
   const options=document.createElement('div');options.id='sponsor-choices';
   document.body.append(options);
   options.innerHTML='<div role="option">No</div><div role="option">Yes</div>';
   options.onclick=e=>{
    const choice=document.createElement('div');choice.className='select__single-value';
    choice.textContent=e.target.textContent;sponsor.parentElement.append(choice);options.remove();
   };
  };
  const city=document.querySelector('#location-city');
  city.oninput=()=>{
   (window.cityQueries??=[]).push(city.value);
   if(city.value!=='Aus')return;
   setTimeout(()=>{
   const list=document.querySelector('#suggestions');
   list.innerHTML='<div role="option">Austin, Minnesota</div><div role="option">Austin, Texas</div><div role="option">Austin, TX, United States</div>';
   list.children[1].onclick=()=>{city.value='';list.innerHTML='<div class="select__single-value">Austin, Texas</div><div role="option">Austin, TX, United States</div>';};
   },250);
  };
  const state=document.querySelector('#state-combo');
  state.oninput=()=>{
   if(state.value!=='Cal')return;
   const list=document.querySelector('#state-options');
   list.innerHTML='<div role="option">Colorado</div><div role="option">California (CA)</div>';
   list.lastChild.onclick=()=>{state.value='';list.innerHTML='<div class="select__single-value">California (CA)</div>';};
  };
  const input=document.querySelector('#gender');
  input.onkeydown=()=>{
   const list=document.querySelector('#choices');
   list.innerHTML='<div role="option">Woman</div>';
   list.firstChild.onclick=event=>{const choice=event.target.textContent;list.innerHTML='<div class="select__single-value"></div>';list.firstChild.textContent=choice;};
  };
 });
 await job.bringToFront();
 await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
 await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&v.document.querySelector('#fill-profile')?.value==='jane'),null,{polling:100,timeout:12000});
 const pending=ui.evaluate(message=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).chrome.runtime.sendMessage(message),{...message,request:{...message.request,values:{}}});
 pending.catch(()=>{}); // Closing the fixture on assertion failure also cancels the pending call.
 await job.waitForFunction(()=>document.querySelector('#work-auth').value==='Yes'&&document.querySelector('#citizen').value==='No');
 assert.equal(await job.locator('#person-options').innerText(),'Yes');
 assert.equal(await job.locator('#citizen').inputValue(),'No');
 assert.equal(await job.locator('#earnings').inputValue(),'');
 assert.equal(await job.locator('#contract').inputValue(),'N/A');
 // Replace a filled control while the remaining classification request is pending.
 await ui.waitForFunction(async id=>(await chrome.storage.session.get('input-result:'+id))['input-result:'+id]?.status==='complete',tabId,{polling:100});
 await job.locator('#contract').evaluate(el=>{const fresh=el.cloneNode();fresh.value='';el.replaceWith(fresh);});
 await worker.evaluate(()=>globalThis.releaseLabels());
 for(let i=0;i<150&&!await worker.evaluate(()=>!!globalThis.releaseDraft);i++)await job.waitForTimeout(100);
 const focused=await job.evaluate(()=>window.visibleFocus);
 for(const id of ['sponsor','location-city','gender','race','orientation','disability','veteran'])assert(focused.includes(id),id+' must be visible on focus');
 assert(!focused.includes('trans'));
 assert.equal(await job.locator('#city').inputValue(),'Austin');
 assert.equal(await job.locator('#essay').inputValue(),'');
 assert.equal(await job.locator('#state').inputValue(),'CA');
 assert.equal(await job.locator('#state-options').innerText(),'California (CA)');
 assert.equal(await job.locator('#hispanic').inputValue(),'No');
 assert.equal(await job.locator('#referral').inputValue(),'N/A');
 assert.equal(await job.locator('#currency').inputValue(),'USD - United States Dollar');
 assert.equal(await job.locator('#start').inputValue(),'1-2 weeks');
 assert.equal(await job.locator('#pay-band').inputValue(),'$140k-$160k');
 assert.equal(await job.locator('#earnings').inputValue(),'150000');
 assert.equal(await worker.evaluate(()=>globalThis.payCalls),1);
 assert.equal(await job.locator('#contract').inputValue(),'N/A');
 assert.equal(await job.locator('#contract-title').inputValue(),'N/A');
 assert.deepEqual(await job.evaluate(()=>window.cityQueries),['Aus']);
 assert.equal(await job.locator('#suggestions .select__single-value').innerText(),'Austin, Texas');
 assert.equal(await job.locator('.select__control .select__single-value').innerText(),'Yes');
 await worker.evaluate(()=>globalThis.releaseDraft());
 const reply=await pending;
 assert.equal(reply.ok,true,reply.error);
 assert.deepEqual(await job.evaluate(()=>['city','orientation','disability','veteran','essay','existing','auth','pay'].map(id=>document.getElementById(id).value)),
  ['Austin',"I don't wish to answer",'Yes','No, I am not a veteran or active member','I built Python APIs.','Manual response','','150000']);
 assert.equal(await job.locator('#trans').inputValue(),'');
 assert.equal(await job.locator('.select__control .select__single-value').innerText(),'Yes');
 assert.equal(await job.locator('[name=usa]:checked').inputValue(),'Y');
 assert(await job.locator('#race').isChecked());
 assert(!await job.locator('#other').isChecked());
 assert.equal(await job.locator('#choices').innerText(),'Woman');
 assert.equal(reply.result.fields.filter(f=>f.question&&f.status==='filled').length,24);
 assert.deepEqual(await worker.evaluate(()=>globalThis.asked),[{label:'Describe your experience with Python (100 words)',limit:100,characters:4000}]);
 const [verification]=await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>{
   const scan=einerGreenhouse.scan();
   const missing=scan.fields.filter(f=>f.missing).map(f=>f.label);
   let blocked=false;
   try{einerGreenhouse.submitApplication(scan);}catch(e){blocked=e.message.includes('Complete or correct');}
   return {missing,blocked};
 }}),tabId);
 assert.deepEqual(verification.result,{missing:['Are you legally authorized to work without sponsorship?'],blocked:true});
 console.log('PASS: concurrent classification, separate work authorization and citizenship, salary wording, professional draft, existing answers, ambiguous questions and model input boundaries.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
