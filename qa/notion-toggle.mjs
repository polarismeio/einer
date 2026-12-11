const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-toggle-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://jobs.example/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/launcher.js',(await readFile(ext+'/launcher.js','utf8')).replace('mode:"closed"','mode:"open"'));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'winter@astra.ai',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'winter@astra.ai'};
  if(path==='/health')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:false},gmail:{connected:false}};
  if(path==='/drive/resume')return {connected:false,file:null};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/jobs/status'||path==='/jobs'||path==='/jobs/remove'){
   const url=JSON.parse(file).url;globalThis.jobsFixture||=new Set();globalThis.jobCalls||=[];jobCalls.push({path,url});
   if(path==='/jobs/status'){
    const saved=jobsFixture.has(url);if(globalThis.delayStatus){globalThis.delayStatus=false;await new Promise(r=>globalThis.releaseStatus=r);}
    return {saved};
   }
   if(path==='/jobs')jobsFixture.add(url);
   if(path==='/jobs/remove'){if(globalThis.failRemove)throw Error('Notion unavailable');jobsFixture.delete(url);}
   return {saved:jobsFixture.has(url),message:path==='/jobs'?'Saved to Notion':'Removed from Notion'};
  }
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();await job.route('https://jobs.example/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Job</h1>'}));await job.goto('https://jobs.example/one');
 const p=await c.newPage();await p.goto(new URL('popup.html',worker.url()).href);
 await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();await p.waitForFunction(()=>!document.querySelector('#backend-disconnect').hidden);await p.close();await job.bringToFront();
 const inject=()=>worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({url:'https://jobs.example/*'});await chrome.scripting.executeScript({target:{tabId:tab.id},files:['job-context.js','launcher.js']});});
 await inject();const button=job.locator('.launch');await job.locator('.launch:enabled').waitFor();
 assert.equal(await button.getAttribute('aria-label'),'Save this link to Notion');
 await button.click();await job.locator('.launch.saved:enabled').waitFor();assert.match(await button.getAttribute('aria-label'),/Remove this job row/);
 await button.click();await job.locator('.launch:not(.saved):enabled').waitFor();assert.equal(await worker.evaluate(()=>jobsFixture.size),0);
 // Existing rows are recognized on reload, without adding another row.
 await worker.evaluate(()=>jobsFixture.add('https://jobs.example/one'));await job.reload();await inject();await job.locator('.launch.saved:enabled').waitFor();
 await worker.evaluate(()=>globalThis.failRemove=true);await button.click();await job.locator('.feedback').filter({hasText:'Notion unavailable'}).waitFor();await job.locator('.launch.saved:enabled').waitFor();
 assert.equal(await worker.evaluate(()=>jobsFixture.size),1);await worker.evaluate(()=>globalThis.failRemove=false);
 // Dragging is not a removal click.
 const before=await worker.evaluate(()=>jobCalls.filter(c=>c.path==='/jobs/remove').length);const box=await button.boundingBox();
 await job.mouse.move(box.x+20,box.y+20);await job.mouse.down();await job.mouse.move(box.x-100,box.y+100,{steps:8});await job.mouse.up();
 assert.equal(await worker.evaluate(()=>jobCalls.filter(c=>c.path==='/jobs/remove').length),before);
 // An old saved-status response cannot turn a different SPA URL into X.
 await worker.evaluate(()=>globalThis.delayStatus=true);await inject();await worker.evaluate(()=>new Promise((resolve,reject)=>{const started=Date.now(),timer=setInterval(()=>{if(globalThis.releaseStatus){clearInterval(timer);resolve();}else if(Date.now()-started>10000){clearInterval(timer);reject(Error('Status request did not start'));}},20)}));
 await job.evaluate(()=>history.pushState({},'','/two'));await job.waitForTimeout(2200);await worker.evaluate(()=>releaseStatus());
 await job.locator('.launch:not(.saved):enabled').waitFor();await button.click();await job.locator('.launch.saved:enabled').waitFor();
 assert(await worker.evaluate(()=>jobsFixture.has('https://jobs.example/two')));
 assert(await worker.evaluate(()=>jobsFixture.has('https://jobs.example/one')));
 console.log('PASS: plus adds, X removes, reload detects saved rows, failure preserves X, drag does not delete, stale SPA status discarded.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
