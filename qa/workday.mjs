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
 const login='https://dentsuaegis.wd3.myworkdayjobs.com/en-US/dan_global/login';
 const body=`<button data-automation-id="jobPostingApplyButton">Apply</button>
 <script>
 window.clicks=JSON.parse(sessionStorage.getItem('clicks')||'[]');
 document.addEventListener('click',event=>{
  window.clicks.push(event.target.innerText);
  if(event.target.innerText==='Apply')setTimeout(()=>document.body.insertAdjacentHTML('beforeend',${JSON.stringify(menu)}),450);
  if(event.target.id==='manual'){
   if(!${direct}){
    sessionStorage.setItem('clicks',JSON.stringify(window.clicks));
    location.assign('${login}');
    return;
   }
   history.pushState({},'',location.pathname+'/apply/applyManually');
  }
  if(event.target.id==='manual'||event.target.id==='email'){
   setTimeout(()=>document.body.innerHTML='<input type="email"><input type="password"><button>Sign In</button><a id="register" data-automation-id="createAccountLink" href="#">Create Account</a>',550);
  }
  if(event.target.id==='register'){
   event.preventDefault();
   setTimeout(()=>document.body.innerHTML='<form><input type="email"><input type="password"><input type="password"><p>Review the Privacy Notice</p><input id="notice" type="checkbox"><label for="notice">I have read the Privacy Notice</label><label><input id="marketing" type="checkbox">Email job alerts</label><button type="submit" data-automation-id="createAccountSubmitButton">Create Account</button></form>',350);
  }
 });
 if(location.href==='${login}'){
    document.body.innerHTML='<button>Sign in with Google</button><button id="email">Sign in with Email</button><a href="#">Create Account</a><input hidden type="password" data-automation-id="verifyPassword">';
 }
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
 if(!direct){
  await job.waitForFunction(()=>window.clicks?.length===1);
  await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.close());
  await job.waitForURL(login);
 }
 await job.waitForFunction(()=>document.querySelector('form input[type=email]')?.value==='candidate@example.test');
 await job.waitForTimeout(400);
 assert.deepEqual(await job.evaluate(()=>window.clicks),['Apply','Apply Manually',...(direct?[]:['Sign in with Email']),'Create Account']);
 assert(await job.locator('input[type=password]').evaluateAll(([a,b])=>a.value.length>=16&&a.value===b.value&&
  [/[a-z]/,/[A-Z]/,/[0-9]/,/[^a-z0-9]/i].every(re=>re.test(a.value))));
 if(!direct)await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent.includes('password filled'));
 assert(await worker.evaluate(async()=>{
  const states=Object.entries(await chrome.storage.session.get(null)).filter(([key])=>key.startsWith('workday:'));
  return states.length===1&&!states[0][1].busy&&Object.keys(states[0][1]).every(k=>['posting','status','busy','expires'].includes(k));
 }));
 assert.equal(await job.locator('#notice').isChecked(),false);
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#workday-notice')?.hidden===false);
 await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0].document.querySelector('#workday-notice').click());
 await job.waitForFunction(()=>document.querySelector('#notice').checked);
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent.includes('Privacy Notice checked'));
 assert.equal(await job.locator('#marketing').isChecked(),false);
 assert.equal(await job.locator('#notice').isChecked(),true);
 assert.equal(await job.evaluate(()=>window.clicks.filter(s=>s==='Create Account').length),1);
 // Test the injected function directly without returning passwords to Node.
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://dentsuaegis.wd3.myworkdayjobs.com/*'}))[0].id);
 const confirmNotice=()=>ui.evaluate(async id=>{
  const {workdayNotice}=await import('./workday.js');
  const tab=await chrome.tabs.get(id);
  const [res]=await chrome.scripting.executeScript({target:{tabId:id},func:workdayNotice,args:[tab.url,'candidate@example.test',true]});
  return res.result;
 },tabId);
 assert.equal(await confirmNotice(),'checked');
 assert.equal(await job.locator('#notice').isChecked(),true);
 await job.evaluate(()=>{
  document.querySelector('#notice').checked=false;
  document.querySelector('label[for=notice]').append(' and agree to receive marketing');
 });
 await confirmNotice();
 assert.equal(await job.locator('input:checked').count(),0);
 await job.evaluate(()=>{
  document.querySelector('label[for=notice]').textContent='I have read the Privacy Notice';
  document.querySelector('form').insertAdjacentHTML('beforeend','<label><input type="checkbox">I have read the Privacy Notice</label>');
 });
 await confirmNotice();
 assert.equal(await job.locator('input:checked').count(),0);
 const inject=async()=>{
  const [response]=await ui.evaluate(async id=>{
   const {chooseWorkdayAction}=await import('./workday.js');
   const tab=await chrome.tabs.get(id);
   return chrome.scripting.executeScript({target:{tabId:id},func:chooseWorkdayAction,args:[tab.url,'manual','candidate@example.test']});
  },tabId);
  return response.result;
 };
 await job.evaluate(()=>{
  document.body.innerHTML='<form><input type="email"><input type="password"><input type="password"><button data-automation-id="createAccountSubmitButton">Create Account</button></form>';
  document.querySelector('input[type=password]').value='fixture';
 });
 assert.equal(await inject(),'review');
 assert(await job.evaluate(()=>{const [a,b]=document.querySelectorAll('input[type=password]');return a.value==='fixture'&&!b.value;}));
 await job.evaluate(()=>{document.body.innerHTML='<form><input type="email"><input type="password"><button>Sign In</button></form>';});
 assert.equal(await inject(),'waiting');
 assert(await job.evaluate(()=>[...document.querySelectorAll('input')].every(el=>!el.value)));
 console.log('PASS: Workday popup opens registration after Apply Manually, fills both password fields and checks only the confirmed Privacy Notice without submitting.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
