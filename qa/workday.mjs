// Offline Workday navigation fixture. No account or network requests.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://dentsuaegis.wd3.myworkdayjobs.com/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/auto-open-worker.js','');
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume')return {connected:false,file:null};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();
 const url='https://dentsuaegis.wd3.myworkdayjobs.com/en-US/dan_global/job/Barcelona/Software-Developer_R1138518-1?q=software';
 const menu=`<div role="dialog">
   <button>Autofill with Resume</button>
   <button hidden>Apply Manually</button>
   <button data-automation-id="applyManually" id="manual">Apply Manually</button>
   <button>Use My Last Application</button>
   <button type="submit">Submit Application</button>
 </div>`;
 const direct=process.env.EINER_WORKDAY_DIRECT==='1';
 const body=`<button data-automation-id="jobPostingApplyButton">Apply</button>
 <script>
 window.clicks=[];
 document.addEventListener('click',event=>{
  window.clicks.push(event.target.innerText);
  if(event.target.innerText==='Apply')setTimeout(()=>document.body.insertAdjacentHTML('beforeend',${JSON.stringify(menu)}),450);
  if(event.target.id==='manual'){
   history.pushState({},'',location.pathname+'/apply/applyManually');
   if(!${direct}){
    document.body.innerHTML='<button>Sign in with Google</button><button id="email">Sign in with Email</button><a href="#">Create Account</a><input hidden type="password" data-automation-id="verifyPassword">';
    return;
   }
  }
  if(event.target.id==='manual'||event.target.id==='email'){
   setTimeout(()=>document.body.innerHTML='<input type="email"><input type="password"><button>Sign In</button><a id="register" data-automation-id="createAccountLink" href="#">Create Account</a>',550);
  }
  if(event.target.id==='register'){
   event.preventDefault();
   setTimeout(()=>document.body.innerHTML='<form><input type="email"><input type="password"><input type="password"><input type="checkbox"><button type="submit" data-automation-id="createAccountSubmitButton">Create Account</button></form>',350);
  }
 });
 </script>`;
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body}));
 await job.goto(url);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result);});
  await new Promise(resolve=>{
   const tx=db.transaction('profiles','readwrite');
   tx.objectStore('profiles').put({id:'qa',name:'Test Candidate',email:'candidate@example.test'});
   tx.oncomplete=resolve;
  });
  db.close();
 });
 await job.bringToFront();await worker.evaluate(()=>chrome.action.openPopup());
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent.includes('Apply Manually'));
 assert.deepEqual(await job.evaluate(()=>window.clicks),[]);
 await ui.evaluate(()=>{
  const popup=chrome.extension.getViews({type:'popup'})[0];
  if(!popup.document.querySelector('#submit-application').hidden)throw Error('Unexpected submit button');
  popup.document.querySelector('#apply').click();
 });
 await job.waitForFunction(()=>document.querySelector('form input[type=email]')?.value==='candidate@example.test');
 await job.waitForTimeout(400);
 assert.deepEqual(await job.evaluate(()=>window.clicks),['Apply','Apply Manually',...(direct?[]:['Sign in with Email']),'Create Account']);
 assert.deepEqual(await job.locator('input[type=password]').evaluateAll(nodes=>nodes.map(el=>el.value)),['','']);
 assert.equal(await job.locator('input[type=checkbox]').isChecked(),false);
 console.log('PASS: Workday popup opens registration after Apply Manually, fills the profile email and leaves password, consent and submission untouched.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
