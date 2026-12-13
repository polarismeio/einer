// Greenhouse custom questions with fully simulated Astra responses.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/auto-open-worker.js','');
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
  if(path==='/applications/preferences')return {gender:'Woman',orientation:'Decline',race:'East Asian',veteran:'No',disability:'Yes',sponsorship:'No'};
  if(path==='/applications/questions'){globalThis.asked=JSON.parse(file).questions;return {answers:['I built Python APIs.']};}
  if(path==='/resume/tailor')return {id:'task',state:'complete'};
  if(path==='/resume/tailor/download')return {id:'pdf',name:'Jane.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 await c.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:'<title>Engineer at Example</title><h1>Engineer at Example</h1><div class="job__description">Build Python APIs with FastAPI and MongoDB. Work with a team of engineers on reliable services and maintain production infrastructure on AWS.</div><form id="application-form"><label>First name<input id="first_name"></label><label for="resume">Resume/CV</label><input id="resume" type="file"><label for="cover">Cover letter</label><input id="cover" type="file"><button>Submit</button></form>'}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane',location:'Austin, TX',email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'}))[0].id);
 await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},files:['greenhouse-form.js']}),tabId);
 const [snapshot]=await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>einerGreenhouse.scan()}),tabId);
 const message={type:'einer-tailored-apply',tabId,documentId:snapshot.documentId,frameId:0,topUrl:job.url(),url:job.url(),profileId:'jane',request:{url:job.url(),documentKey:snapshot.result.documentKey,owner:'jane',values:{'firstName:0':{value:'Jane'}},count:0}};
 await job.bringToFront();
 await job.evaluate(()=>{
  const form=document.querySelector('form');
  form.insertAdjacentHTML('beforeend',`
   <label for="sponsor">Will you require visa sponsorship now or in the future?</label>
   <select id="sponsor"><option value="">Select</option><option>Yes</option><option>No</option></select>
   <fieldset><legend>Are you located within the United States of America?</legend>
   <label><input type="radio" name="usa" value="Y">Yes</label><label><input type="radio" name="usa" value="N">No</label></fieldset>
   <label for="gender">Gender identity</label>
   <div class="select-shell"><input id="gender" role="combobox" aria-controls="choices"><div id="choices"></div></div>
   <fieldset><legend>How would you describe your racial identity?</legend><label><input type="checkbox" id="race">East Asian</label>
   <label><input type="checkbox" id="other">Other</label></fieldset>
   <label for="orientation">Sexual orientation</label><select id="orientation"><option value="">Select</option><option>I don't wish to answer</option></select>
   <label for="disability">Do you have a disability?</label><select id="disability"><option value="">Select</option><option>Yes</option><option>No</option></select>
   <label for="veteran">Protected veteran status</label><select id="veteran"><option value="">Select</option><option>I am not a protected veteran</option></select>
   <label for="essay">Describe your experience with Python (100 words)</label><textarea id="essay" required></textarea>
   <label for="existing">Why this company?</label><textarea id="existing" required>Manual response</textarea>
   <label for="auth">Are you legally authorized to work without sponsorship?</label><input id="auth" type="text" required>
   <label for="pay">What is your expected compensation?</label><input id="pay" required>
  `);
  const input=document.querySelector('#gender');
  input.onkeydown=()=>{
   const list=document.querySelector('#choices');
   list.innerHTML='<div role="option">Woman</div>';
   list.firstChild.onclick=event=>{const choice=event.target.textContent;list.innerHTML='<div class="select__single-value"></div>';list.firstChild.textContent=choice;};
  };
 });
 await job.bringToFront();
 const reply=await ui.evaluate(message=>chrome.runtime.sendMessage(message),{...message,request:{...message.request,values:{}}});
 assert.equal(reply.ok,true,reply.error);
 assert.deepEqual(await job.evaluate(()=>['sponsor','orientation','disability','veteran','essay','existing','auth','pay'].map(id=>document.getElementById(id).value)),
  ['No',"I don't wish to answer",'Yes','I am not a protected veteran','I built Python APIs.','Manual response','','']);
 assert.equal(await job.locator('[name=usa]:checked').inputValue(),'Y');
 assert(await job.locator('#race').isChecked());
 assert(!await job.locator('#other').isChecked());
 assert.equal(await job.locator('#choices').innerText(),'Woman');
 assert.equal(reply.result.fields.filter(f=>f.question&&f.status==='filled').length,8);
 assert.deepEqual(await worker.evaluate(()=>globalThis.asked),[{label:'Describe your experience with Python (100 words)',limit:100,characters:4000}]);
 console.log('PASS: seven personal questions, professional draft, existing answers, ambiguous questions and model input boundaries.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
