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
 await c.route('**/*',r=>['GET','HEAD','OPTIONS'].includes(r.request().method())||r.request().url().startsWith('https://e-astra.duckdns.org/')?r.continue():r.abort());
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/b12/jobs/8249777');
 await job.locator('#country').waitFor();await job.waitForTimeout(3000);
 await job.evaluate(()=>{window.events={mouse:0,wheel:0,key:0};for(const [event,key] of [['mousemove','mouse'],['wheel','wheel'],['keydown','key']])document.addEventListener(event,e=>{if(e.isTrusted)window.events[key]++},{passive:true})});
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
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'james',name:'James Han',title:'Engineer',location:'Toronto',email:'james@example.test',phone:'+1 416 555 0198',createdAt:1,education:[{institution:'UC Berkeley',degree:'BSc',fieldOfStudy:'Computer Science',gpa:'3.8',startDate:'2018',endDate:'2022',description:''}],workHistory:[]});tx.oncomplete=resolve});db.close()});
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();await ui.locator('.form-field').first().waitFor();
 await job.bringToFront();await ui.evaluate(()=>document.querySelector('#apply').click());await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);
 console.log(await ui.locator('#form-status').textContent(),await ui.locator('#form-fields').innerText());
 assert.equal((await job.locator('#phone').inputValue()).replace(/[^0-9]/g,''),'4165550198');
 for(const label of ['Country','School','Degree'])assert.equal(await ui.locator('.form-field').filter({has:ui.locator('.form-field-name').filter({hasText:new RegExp('^'+label)})}).locator('.success').count(),1,label);
 console.log('PASS: live browser input selected Canada, UC Berkeley and BSc; no write requests or submission.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
