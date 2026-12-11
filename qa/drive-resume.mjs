const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-resume-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const file={id:'fixture-file',name:'Resume.pdf',mimeType:'application/pdf',size:12,base64:Buffer.from('%PDF-fixture').toString('base64')};
const backend=await readFile(ext+'/backend.js','utf8');
await writeFile(ext+'/backend.js',backend.replace('  let response;',`
 if(path==='/api/auth/login')return {email:'winter@astra.ai',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'winter@astra.ai'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true,email:'fixture@example.test'},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/drive/resume')return {connected:true,file:${JSON.stringify(file)}};
  if(path==='/drive/resume/download'){globalThis.resumeStarted=true;await new Promise(resolve=>setTimeout(resolve,2500));globalThis.resumeDownloads=(globalThis.resumeDownloads||0)+1;return ${JSON.stringify(file)};}
  if(path==='/applications/search')return {state:'ready',results:[]};
 }
 let response;`));
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));assert(manifest.optional_permissions.includes('downloads'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,acceptDownloads:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();
 await job.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:`<form id="application-form"><label>First name<input id="first_name"></label><label>Email<input id="email"></label><label for="resume">Resume/CV</label><input type="file" id="resume" accept=".pdf,.doc,.docx"><label for="cover">Cover letter</label><input type="file" id="cover"><button>Submit</button></form><script>document.querySelector('form').onsubmit=e=>{e.preventDefault();window.submitted=true};document.querySelector('#resume').onchange=e=>{window.received=e.target.files[0].name}</script>`}));
 await job.goto('https://job-boards.greenhouse.io/fixture/jobs/1');
 const p=await c.newPage();await p.goto(new URL('popup.html',worker.url()).href);
 await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#settings-tab').click();await p.waitForFunction(()=>!document.querySelector('#resume-download').disabled);
 assert.equal(await p.locator('#application #resume-controls').count(),0);
 assert(await p.locator('#settings #resume-controls').isVisible());
 assert(await p.locator('#resume-attach').isDisabled());
 await p.evaluate(()=>{globalThis.originalRequest=chrome.permissions.request;chrome.permissions.request=async()=>false;});
 await p.locator('#resume-download').click();
 await p.waitForFunction(()=>document.querySelector('#resume-status').textContent.includes('Allow downloads'));
 assert.equal(await worker.evaluate(()=>globalThis.resumeDownloads||0),0);
 await p.evaluate(()=>{chrome.permissions.request=globalThis.originalRequest;});
 await p.locator('#resume-download').click();
 await p.waitForFunction(()=>document.querySelector('#resume-status').textContent.includes('Saved in Downloads/Einer'));
 assert.equal(await worker.evaluate(()=>globalThis.resumeDownloads),1);
 const saved=await p.evaluate(async()=>{
  const {localResume}=await import('./local-resume.js');
  const record=await localResume('winter@astra.ai','fixture-file');
  if(await localResume('other@astra.ai','fixture-file'))throw Error('Owner isolation failed');
  return record;
 });
 assert.equal(saved.base64,file.base64);
 assert.equal((await readFile(saved.downloadPath)).toString(),'%PDF-fixture');
 assert.equal(await worker.evaluate(async id=>(await chrome.downloads.search({id}))[0].state,saved.downloadId),'complete');
 // Popup reload preserves the locally saved copy.
 await p.reload();await p.locator('#settings-tab').click();
 await p.waitForFunction(()=>!document.querySelector('#resume-attach').disabled);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);
 // Inactive job tabs cannot receive a file.
 await p.evaluate(()=>document.querySelector('#resume-attach').click());
 await p.waitForFunction(()=>document.querySelector('#resume-status').textContent.includes('tab or session changed'));
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);
 await job.bringToFront();await p.evaluate(()=>document.querySelector('#resume-attach').click());
 await p.waitForFunction(()=>document.querySelector('#resume-status').textContent.includes('selected on the page'));
 assert.equal(await job.evaluate(()=>window.received),'Resume.pdf');
 assert.equal(await job.locator('#resume').evaluate(el=>el.files[0].size),12);
 assert.equal(await job.locator('#cover').evaluate(el=>el.files.length),0);assert(!await job.evaluate(()=>window.submitted));
 // The same explicit action cannot overwrite a file already on the form.
 const before=await worker.evaluate(()=>globalThis.resumeDownloads);assert.equal(before,1);
 const snapshot=await job.evaluate(()=>globalThis.einerGreenhouse); // Isolated-world state is not exposed to the page.
 assert.equal(snapshot,undefined);
 await p.evaluate(()=>document.querySelector('#application-tab').click());await p.waitForTimeout(300);
 assert(await p.locator('#resume-attach').isDisabled());assert.equal(await worker.evaluate(()=>globalThis.resumeDownloads),before);
 // Another application reuses the local copy without contacting Drive.
 await job.reload();await job.bringToFront();
 await p.evaluate(()=>document.querySelector('#application-tab').click());
 await p.waitForFunction(()=>!document.querySelector('#resume-attach').disabled);
 await p.evaluate(()=>document.querySelector('#resume-attach').click());
 await job.waitForFunction(()=>window.received==='Resume.pdf');
 assert.equal(await worker.evaluate(()=>globalThis.resumeDownloads),1);
 // A text-only application must not receive a file, nor can a cover-letter-only form qualify.
 await job.evaluate(()=>document.querySelector('#resume').remove());
 await p.evaluate(()=>document.querySelector('#application-tab').click());await p.waitForTimeout(300);
 assert(await p.locator('#resume-attach').isDisabled());
 console.log('PASS: one local download, popup reload, owner isolation, repeat attachment without Drive download; explicitly selected Drive PDF reaches only the Resume/CV field; no overwrite, cover-letter attachment or submission.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
