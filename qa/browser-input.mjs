const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-phone-education-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));assert(manifest.permissions.includes('debugger'),'The shipped manifest must declare debugger as required');assert(!manifest.optional_permissions?.includes('debugger'));manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/browser-input.js',(await readFile(ext+'/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';","const requireAccess=async()=>({email:'fixture'});"));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
c.setDefaultTimeout(180000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await c.route('https://job-boards.greenhouse.io/**',async r=>r.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse-selects.html','utf8')}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 await job.addStyleTag({content:'.education--container{margin-top:1600px}'});
 await job.evaluate(()=>{window.events={mouse:0,wheel:0,key:0};for(const [event,key] of [['mousemove','mouse'],['wheel','wheel'],['keydown','key']])document.addEventListener(event,e=>{if(e.isTrusted)window.events[key]++},{passive:true})});
 await job.evaluate(()=>{
  window.rhythmSamples={holds:[],clickOffsets:[],wheels:[],shift:0};const down=new Map();
  document.addEventListener('keydown',e=>{if(!e.isTrusted)return;if(e.key==='Shift')window.rhythmSamples.shift++;if(e.key.length===1&&!e.ctrlKey&&!e.metaKey)down.set(e.key,performance.now())});
  document.addEventListener('keyup',e=>{if(down.has(e.key)){window.rhythmSamples.holds.push(performance.now()-down.get(e.key));down.delete(e.key)}});
  document.addEventListener('mousedown',e=>{const el=e.target.closest('input,[role=option]');if(e.isTrusted&&el){const r=el.getBoundingClientRect();window.rhythmSamples.clickOffsets.push(Math.hypot(e.clientX-(r.left+r.width/2),e.clientY-(r.top+r.height/2)))}});
  document.addEventListener('wheel',e=>{if(e.isTrusted)window.rhythmSamples.wheels.push(e.deltaY)},{passive:true});
 });
 const saves=[];const ui=await c.newPage();await ui.route('https://e-astra.duckdns.org/**',r=>{const path=new URL(r.request().url()).pathname;
  if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return r.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/health'||path==='/api/auth/logout')return r.fulfill({json:{ok:true}});
  if(path==='/applications/search')return r.fulfill({json:{state:'ready',company:'Example',since:'2026-09-11',results:[]}});
  if(path==='/profiles/save'){saves.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,sourceDigest:null}})}
  if(path==='/google/connections')return r.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });await ui.goto('chrome-extension://'+id+'/popup.html');
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'james',name:'James Han',title:'Engineer',location:'Toronto',email:'james@example.test',linkedinUrl:'https://www.linkedin.com/in/einer-fixture',phone:'+1 416 555 0198',createdAt:1,education:[{institution:'Example University',degree:'BSc',fieldOfStudy:'Computer Science',gpa:'3.8',startDate:'2018',endDate:'2022',description:''},{institution:'Second University',degree:'MSc',fieldOfStudy:'Physics',gpa:'4.0',startDate:'2022',endDate:'2024',description:''}],workHistory:[]});tx.oncomplete=resolve});db.close()});
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();await ui.locator('.form-field').first().waitFor();
 assert.equal(await ui.locator('#form-fields input, #form-fields select, #form-fields textarea').count(),0);
 const field=name=>ui.locator('.form-field').filter({has:ui.locator('.form-field-name').filter({hasText:name})});
 assert.match(await field(/^Country/).locator('.field-value').textContent(),/Canada.*\+1/);assert.equal(await field(/^Phone/).locator('.field-value').textContent(),'4165550198');
 await job.evaluate(()=>document.querySelector('#linkedin').addEventListener('paste',event=>{window.linkedinPaste={trusted:event.isTrusted,text:event.clipboardData.getData('text/plain')}}));
 await job.bringToFront();await ui.evaluate(()=>document.querySelector('#apply').click());await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);
 assert.equal(await ui.locator('#form-status').textContent(),'');
 assert.equal(await job.locator('#phone').inputValue(),'4165550198');assert.equal(await job.locator('#country').inputValue(),'');assert.match(await job.locator('#country-holder .select__single-value').textContent(),/Canada/);
 assert.equal(await job.locator('.education--form').count(),2);assert.equal(await job.locator('.education--form').nth(0).locator('.select__single-value').allTextContents().then(a=>a.join('|')),"Example University|Bachelor's Degree|Computer Science");
 assert.equal(await job.locator('.education--form').nth(1).locator('.select__single-value').allTextContents().then(a=>a.join('|')),"Second University|Master's Degree|Physics");assert.equal(await job.locator('#gpa--1').inputValue(),'4.0');assert.equal(await ui.locator('.success').count(),14);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);assert.equal(await job.evaluate(()=>Boolean(window.submitted)),false);assert(await ui.locator('#history-section').isHidden());
 assert.deepEqual(await job.evaluate(()=>window.linkedinPaste),{trusted:true,text:'https://www.linkedin.com/in/einer-fixture'});
 assert.equal(await job.locator('#linkedin').inputValue(),'https://www.linkedin.com/in/einer-fixture');
 await ui.locator('body').screenshot({path:'docs/screenshots/greenhouse-autofill.png'});
 const samples=await job.evaluate(()=>window.rhythmSamples);
 assert(samples.holds.length>50);assert(new Set(samples.holds.map(Math.round)).size>10);assert(samples.shift>0);
 assert(samples.clickOffsets.some(offset=>offset>1));assert(samples.wheels.length>9);assert(samples.wheels.every(delta=>Math.abs(delta)<=141));
 console.log('Input rhythm:',{keyHolds:samples.holds.length,shortestMs:Math.round(Math.min(...samples.holds)),longestMs:Math.round(Math.max(...samples.holds)),shiftPresses:samples.shift,wheelTicks:samples.wheels.length});
 const events=await job.evaluate(()=>window.events);assert(events.mouse>10);assert(events.wheel>0);assert(events.key>10);console.log(events);
 const assertDetached=()=>ui.evaluate(async()=>{const [tab]=await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'});await chrome.debugger.attach({tabId:tab.id},'1.3');await chrome.debugger.detach({tabId:tab.id});});
 await assertDetached();
 await job.reload();await ui.evaluate(()=>document.querySelector('#application-tab').click());
 await ui.waitForFunction(()=>!document.querySelector('#apply').disabled);
 await job.bringToFront();await ui.evaluate(()=>document.querySelector('#apply').click());
 await job.waitForFunction(()=>document.querySelector('#country').value.length>0);
 await job.keyboard.press('Escape');await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);
 assert.equal(await job.locator('#first_name').inputValue(),'');assert.equal(await job.locator('#phone').inputValue(),'');
 await assertDetached();
 await job.evaluate(()=>{document.querySelector('#country-holder').innerHTML='<label for="country">Country</label><select id="country"><option value="">Select</option><option value="US">United States +1</option><option value="CA">Canada +1</option></select>'});
 const nativeResult=await ui.evaluate(async()=>{
  const [tab]=await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'});
  const [scan]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:()=>einerGreenhouse.scan()});
  const session=await chrome.runtime.sendMessage({type:'einer-input-start',tabId:tab.id,documentId:scan.documentId,url:scan.result.url});if(!session.ok)throw Error(session.error);
  try {
   const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[scan.documentId]},func:request=>einerGreenhouse.fill(request),args:[{...scan.result,owner:'fixture',inputToken:session.token,fields:[{id:scan.result.fields.find(f=>f.kind==='phoneCountry').id,value:'Canada (+1)',country:'CA',code:'+1'}]}]});
   return result.result;
  } finally {await chrome.runtime.sendMessage({type:'einer-input-stop',tabId:tab.id,token:session.token})}
 });
 assert.equal(await job.locator('#country').inputValue(),'CA');assert.equal(nativeResult.fields.find(f=>f.kind==='phoneCountry').status,'filled');
 console.log('PASS: real Chrome mouse, wheel and keyboard input fills phone, two education rows and text, with no submission.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
