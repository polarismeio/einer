const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-form-permissions-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://company.test/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://company.test/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await c.route('https://company.test/**',r=>r.fulfill({contentType:'text/html',body:'<script type="application/ld+json">{"@type":"JobPosting","title":"Platform Developer","hiringOrganization":{"name":"Example"},"description":"Develop and maintain software for our distributed data platform. Work with engineers and operators to improve customer support and service reliability."}</script><h1>Platform Developer</h1><iframe src="https://job-boards.greenhouse.io/example/jobs/1"></iframe>'}));
 const html=await readFile('qa/fixtures/greenhouse.html','utf8');await c.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:html}));
 const job=await c.newPage();await job.goto('https://company.test/jobs/1');
 const ui=await c.newPage();await ui.route('https://e-astra.duckdns.org/**',r=>{
  const path=new URL(r.request().url()).pathname;
  if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return r.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/health')return r.fulfill({json:{ok:true}});
  if(path==='/applications/search')return r.fulfill({json:{state:'ready',company:'Example',since:'2026-09-11',results:[]}});
  if(path==='/google/connections')return r.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });
 await ui.goto('chrome-extension://'+id+'/popup.html');await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.locator('#enable-form').waitFor();assert.equal(await ui.locator('.form-field').count(),0);
 const admin=await c.newPage();await admin.goto('chrome://extensions');await admin.evaluate(id=>chrome.developerPrivate.addHostPermission(id,'https://job-boards.greenhouse.io/*'),id);await admin.close();await ui.bringToFront();
 await ui.locator('#enable-form').click();await ui.locator('.form-field').first().waitFor();assert(await ui.locator('#enable-form').isHidden());
 assert.equal(await worker.evaluate(()=>chrome.permissions.contains({origins:['https://*/*']})),false);
 const posting=await ui.evaluate(async()=>{
  const {greenhouseFrame,readParent,checkEmbedding}=await import('./embedded.js');
  const [{id:tabId}]=await chrome.tabs.query({url:'https://company.test/*'});
  const results=await chrome.scripting.executeScript({target:{tabId,allFrames:true},func:()=>({...einerGreenhouse.scan(),directChild:window!==top&&parent===top})});
  const target=greenhouseFrame(results.find(x=>!x.frameId),results.find(x=>x.frameId));
  const job=await readParent(tabId,target);
  await chrome.scripting.executeScript({target:{tabId},func:()=>document.querySelector('iframe').hidden=true});
  let blocked=false;
  try{await checkEmbedding(tabId,target,job);}catch{blocked=true;}
  await chrome.scripting.executeScript({target:{tabId},func:()=>document.querySelector('iframe').hidden=false});
  return {title:job.title,blocked};
 });
 assert.deepEqual(posting,{title:'Platform Developer',blocked:true});
 // Revocation removes readable fields on the next scan without claiming successful fills.
 await worker.evaluate(()=>chrome.permissions.remove({origins:['https://job-boards.greenhouse.io/*']}));await ui.locator('#enable-form').waitFor();assert.equal(await ui.locator('.form-field').count(),0);
 console.log('PASS: embedded forms require an explicit scoped permission, then scan correctly; broad website permission is not added, and revocation clears fields.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
