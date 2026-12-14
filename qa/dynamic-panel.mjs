// Exercise the real Chrome scripting boundary with a simulated application and Astra.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://careers.example.test/*');
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/applications/form-answers'){
   const {fields}=JSON.parse(file);
   if(fields.length!==1||fields[0].label!=='Primary tool')throw Error('Unexpected question');
   return {aiFields:1,items:[{id:fields[0].id,values:['Python']}]};
  }
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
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
 console.log('Side panel passed');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
