const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-code-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const backend=await readFile(ext+'/backend.js','utf8');
await writeFile(ext+'/backend.js',backend.replace('  let response;',`
 if(path==='/api/auth/login')return {email:'winter@astra.ai',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'winter@astra.ai'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:false},gmail:{connected:true,email:'owner@example.test'}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/drive/resume')return {connected:false,file:null};
  if(path==='/gmail/greenhouse-code'){
   const data=JSON.parse(file);if(data.email!=='owner@example.test'||data.company!=='Acme')throw Error('Wrong matching context');
   globalThis.codeReads=(globalThis.codeReads||0)+1;await new Promise(r=>setTimeout(r,500));
   return globalThis.codeReply||{state:'ready',code:'AB12CD34'};
  }
  if(path==='/applications/search')return {state:'ready',results:[]};
 }
 let response;`));
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();let split=false;
 await job.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:`<title>Job Application for Engineer at Acme</title><form id="application-form"><label>First name<input id="first_name"></label><label>Email<input id="email" value="owner@example.test"></label><fieldset><legend>Security code</legend>${split?Array.from({length:8},(_,i)=>`<input type="text" maxlength="1" id="digit${i}">`).join(''):'<label>Security code<input id="security-code" maxlength="8" autocomplete="one-time-code"></label>'}</fieldset><button>Submit</button></form><script>document.querySelector('form').onsubmit=e=>{e.preventDefault();window.submitted=true};</script>`}));
 await job.goto('https://job-boards.greenhouse.io/acme/jobs/1');
 const p=await c.newPage();await p.goto(new URL('popup.html',worker.url()).href);
 await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();await p.locator('#application-tab').click();
 await p.waitForFunction(()=>!document.querySelector('#verification-fill').disabled);
 // Popup active as a tab: worker must reject before any Gmail read.
 await p.locator('#verification-fill').click();await p.waitForFunction(()=>document.querySelector('#verification-status').textContent.includes('tab or session changed'));
 assert.equal(await worker.evaluate(()=>globalThis.codeReads||0),0);
 await job.bringToFront();
 // No matching email is surfaced as status, with no input mutation.
 await worker.evaluate(()=>globalThis.codeReply={state:'not_found',message:'No matching recent code yet.'});
 await p.evaluate(()=>document.querySelector('#verification-fill').click());await p.waitForFunction(()=>document.querySelector('#verification-status').textContent.includes('No matching'));
 assert.equal(await job.locator('#security-code').inputValue(),'');
 await worker.evaluate(()=>globalThis.codeReply=null);
 // A code entered by the user during the Gmail request must not be overwritten.
 await p.evaluate(()=>document.querySelector('#verification-fill').click());await job.locator('#security-code').fill('MANUAL12');
 await p.waitForFunction(()=>document.querySelector('#verification-status').textContent.includes('already has a code'));
 assert.equal(await job.locator('#security-code').inputValue(),'MANUAL12');
 await job.locator('#security-code').fill('');await p.evaluate(()=>document.querySelector('#application-tab').click());
 await p.waitForFunction(()=>!document.querySelector('#verification-fill').disabled);
 await p.evaluate(()=>document.querySelector('#verification-fill').click());await job.waitForFunction(()=>document.querySelector('#security-code').value==='AB12CD34');
 assert(!await job.evaluate(()=>window.submitted));
 // Eight-box prompt receives the same code without clicking Submit.
 split=true;await job.reload();await job.bringToFront();await p.evaluate(()=>document.querySelector('#application-tab').click());
 await p.waitForFunction(()=>!document.querySelector('#verification-fill').disabled);
 await p.evaluate(()=>document.querySelector('#verification-fill').click());
 await job.waitForFunction(()=>[...document.querySelectorAll('fieldset input')].map(el=>el.value).join('')==='AB12CD34');
 assert(!await job.evaluate(()=>window.submitted));
 assert.equal(await worker.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null)).includes('AB12CD34')),false);
 // Exercise Submit through the popup against a simulated application only.
 await job.reload();await job.bringToFront();
 await job.evaluate(()=>{
  const form=document.querySelector('form');
  form.querySelector('fieldset').remove();
  form.querySelector('#first_name').required=true;
  form.querySelector('button').textContent='Submit application';
  form.onsubmit=event=>{
   event.preventDefault();window.clicks=(window.clicks||0)+1;
   setTimeout(()=>form.insertAdjacentHTML('beforeend','<label>Security code<input autocomplete="one-time-code" id="security-code" maxlength="8"></label>'),300);
  };
 });
 await p.evaluate(()=>document.querySelector('#application-tab').click());
 await p.waitForTimeout(2400);
 await p.waitForFunction(()=>!document.querySelector('#submit-application').disabled);
 const submit=()=>p.evaluate(()=>document.querySelector('#submit-application').click());
 await p.locator('.attach-row').screenshot({path:'docs/screenshots/submit.png'});
 const reads=await worker.evaluate(()=>globalThis.codeReads);
 await submit();
 await p.waitForFunction(()=>document.querySelector('#submit-status').textContent.includes('Complete or correct'));
 assert.equal(await job.evaluate(()=>window.clicks||0),0);
 assert.equal(await worker.evaluate(()=>globalThis.codeReads),reads);
 await job.locator('#first_name').fill('Test');
 await job.evaluate(()=>document.querySelector('form').insertAdjacentHTML('beforeend','<div class="file-upload" aria-required="true"><div class="upload-label">Resume/CV</div></div>'));
 await submit();
 await p.waitForFunction(()=>document.querySelector('#submit-status').textContent.includes('Resume/CV'));
 assert.equal(await job.evaluate(()=>window.clicks||0),0);
 await job.evaluate(()=>document.querySelector('.file-upload').insertAdjacentHTML('beforeend','<div class="file-upload__filename">Fixture.pdf</div>'));


 await worker.evaluate(()=>{globalThis.codeReply={state:'not_found',message:'Not yet'};});
 await submit();await submit();
 await job.waitForSelector('#security-code');
 await p.bringToFront();
 await job.waitForTimeout(1500);
 assert.equal(await worker.evaluate(()=>globalThis.codeReads),reads+1);
 await worker.evaluate(()=>globalThis.codeReply=null);
 await job.waitForFunction(()=>document.querySelector('#security-code').value==='AB12CD34',null,{polling:200});
 await job.bringToFront();
 assert.equal(await job.evaluate(()=>window.clicks),1);
 await p.waitForFunction(()=>!document.querySelector('#submit-application').disabled);
 await submit();
 await p.waitForFunction(()=>document.querySelector('#submit-status').textContent.includes('already clicked'));
 assert.equal(await job.evaluate(()=>window.clicks),1);
 assert(!await worker.evaluate(async()=>JSON.stringify(await chrome.storage.session.get(null)).includes('AB12CD34')));
 const priorReads=await worker.evaluate(()=>globalThis.codeReads);
 await job.reload();await job.bringToFront();
 await job.evaluate(()=>{
  document.querySelector('fieldset').remove();
  document.querySelector('form').onsubmit=e=>{e.preventDefault();history.pushState({},'', '/acme/jobs/1/confirmation');};
 });
 await p.evaluate(()=>document.querySelector('#application-tab').click());
 await p.waitForTimeout(2300);
 await submit();
 await job.waitForURL('**/confirmation');
 await job.waitForTimeout(1000);
 assert.equal(await worker.evaluate(()=>globalThis.codeReads),priorReads);
 console.log('PASS: navigation after Submit does not trigger Gmail reads.');
 console.log('PASS: incomplete form blocked, one explicit submit, delayed Gmail code, no duplicate submission.');
 console.log('PASS: single and split code inputs, matching request context, not-found status, active-tab guard, existing-code race, no submit or code persistence.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
