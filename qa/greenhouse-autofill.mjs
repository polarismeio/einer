const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-autofill-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));
manifest.host_permissions.push('https://job-boards.greenhouse.io/*','https://company.test/*');
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:(await chrome.storage.session.get('qaTarget')).qaTarget||'https://job-boards.greenhouse.io/example/jobs/1'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 const fixture=await readFile('qa/fixtures/greenhouse.html','utf8');
 const legacy=fixture.replace('id="application-form"','id="application_form"').replaceAll('for="first_name"','for="job_application_first_name"').replace('id="first_name"','id="job_application_first_name" name="job_application[first_name]"');
 await c.route('https://job-boards.greenhouse.io/**',route=>route.fulfill({contentType:'text/html',body:route.request().url().endsWith('/legacy')?legacy:fixture}));
 await c.route('https://company.test/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Company careers</h1><iframe src="https://job-boards.greenhouse.io/example/jobs/embedded"></iframe><iframe src="https://unrelated.test/ads"></iframe><iframe hidden src="https://job-boards.greenhouse.io/example/jobs/hidden"></iframe>'}));
 await c.route('https://unrelated.test/**',route=>route.fulfill({contentType:'text/html',body:'<input id="email" value="unrelated">'}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 let history=[],failHistory=false,holdAccess=false,releaseAccess;
 const popup=async()=>{const p=await c.newPage();await p.route('http://127.0.0.1:8765/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login')return route.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session'){if(holdAccess)return new Promise(resolve=>{releaseAccess=async()=>{await route.fulfill({json:{email:'winter@astra.ai'}});resolve()}});return route.fulfill({json:{email:'winter@astra.ai'}});}
  if(path==='/api/auth/logout'||path==='/health')return route.fulfill({json:{ok:true}});
  if(path==='/applications/search')return route.fulfill(failHistory?{status:503,json:{detail:'Notion unavailable'}}:{json:{state:'ready',company:'Example',since:'2026-09-11',results:history}});
  throw Error(path);
 });await p.goto('chrome-extension://'+id+'/popup.html');return p;};
 let ui=await popup();assert(await ui.locator('#application').isHidden());
 await ui.evaluate(async()=>{
  const db=await new Promise((resolve,reject)=>{const req=indexedDB.open('einer',2);req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error)});
  await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');
   tx.objectStore('profiles').put({id:'james',name:'James Han',title:'Engineer',location:'London',email:'james@example.test',phone:'+4412345678',linkedinUrl:'https://www.linkedin.com/in/james',createdAt:1});
   tx.objectStore('profiles').put({id:'jane',name:'Jane Doe',title:'Designer',location:'Berlin',email:'jane@example.test',phone:'+4912345678',createdAt:2});tx.oncomplete=resolve});db.close();
 });
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.locator('.form-field').first().waitFor();assert(await ui.locator('#history-section').isHidden());assert(await ui.locator('#refresh-applications').isHidden());
 await ui.locator('#fill-profile').selectOption('james');
 const field=label=>ui.locator('.form-field').filter({has:ui.locator('label').filter({hasText:label})});
 assert.equal(await ui.locator('.form-field').count(),12);
 assert.equal(await field(/^First Name/).locator('input').inputValue(),'James');
 assert.equal(await field(/^Last Name/).locator('input').inputValue(),'Han');
 assert.match(await field(/^Location/).textContent(),/Manual/);
 await field(/^Github/).locator('input').fill('https://github.com/james');
 await ui.locator('#fill-fields:enabled').click();await field(/^First Name/).locator('.success').waitFor();
 assert.equal(await job.locator('#first_name').inputValue(),'James');assert.equal(await job.locator('#last_name').inputValue(),'Han');assert.equal(await job.locator('#email').inputValue(),'james@example.test');
 assert.equal(await ui.locator('.success').count(),5);assert.equal(await job.locator('#github').inputValue(),'');
 assert.equal(await job.locator('#salary').inputValue(),'');assert.equal(await job.locator('#location').inputValue(),'');assert.equal(await job.locator('#resume').evaluate(e=>e.files.length),0);assert.equal(await job.locator('#consent').isChecked(),false);assert.equal(await job.evaluate(()=>Boolean(window.submitted)),false);
 assert((await job.evaluate(()=>window.events)).includes('email'));
 await job.locator('#phone').fill('user-entered');await field(/^Phone/).getByText('Existing',{exact:true}).waitFor();
 await ui.locator('#fill-profile').selectOption('jane');assert.equal(await ui.locator('.success').count(),0);
 await ui.locator('#fill-fields:enabled').click();await field(/^First Name/).locator('.success').waitFor();assert.equal(await job.locator('#first_name').inputValue(),'Jane');assert.equal(await job.locator('#phone').inputValue(),'user-entered');
 await job.locator('#email').fill('');await new Promise(r=>setTimeout(r,2200));
 await field(/^Email \*/).locator('input').fill('invalid');await ui.locator('#fill-fields:enabled').click();await ui.waitForFunction(()=>document.querySelector('#fill-profile').disabled===false);assert.match(await field(/^Email \*/).textContent(),/Check value/);assert.equal(await field(/^Email \*/).locator('.success').count(),0);
 await field(/^Email \*/).locator('input').fill('jane@example.test');await ui.locator('#fill-fields:enabled').click();await field(/^Email \*/).locator('.success').waitFor();
 await job.evaluate(()=>{const label=document.createElement('label');label.htmlFor='new-question';label.textContent='New custom question*';const input=document.createElement('input');input.id='new-question';document.forms[0].append(label,input)});await field(/^New custom question/).waitFor();
 history=[{position:'Previous Engineer',profile:'James',date:'2026-12-01',notionUrl:'https://notion.so/example'}];await ui.locator('#application-tab').click();await ui.locator('#history-section').waitFor();assert(await ui.locator('#refresh-applications').isVisible());
 await ui.locator('#application').evaluate(el=>el.scrollTop=document.querySelector('#application-form-fields').offsetTop-el.offsetTop);await ui.locator('body').screenshot({path:'docs/screenshots/greenhouse-autofill.png'});
 history=[];await ui.locator('#refresh-applications').click();await ui.locator('#history-section').waitFor({state:'hidden'});
 failHistory=true;await ui.locator('#application-tab').click();await ui.locator('#history-error').waitFor();assert(await ui.locator('#history-section').isHidden());assert(await ui.locator('#application-form-fields').isVisible());failHistory=false;
 // An embedded Greenhouse form remains usable even with an unrelated cross-origin iframe.
 await ui.close();const embedded=await c.newPage();await embedded.goto('https://company.test/careers/job');
 await worker.evaluate(()=>chrome.storage.session.set({qaTarget:'https://company.test/careers/job'}));
 ui=await popup();await ui.locator('#application-tab').click();await ui.locator('.form-field').first().waitFor();await ui.locator('#fill-profile').selectOption('james');await ui.locator('#fill-fields:enabled').click();await ui.locator('.success').first().waitFor();
 assert.equal(await embedded.frameLocator('iframe').first().locator('#first_name').inputValue(),'James');assert.equal(await embedded.frameLocator('iframe').nth(1).locator('#email').inputValue(),'unrelated');assert.equal(await embedded.frameLocator('iframe').nth(2).locator('#first_name').inputValue(),'');
 // Success is tied to the document; navigation drops it, and logout gates all controls.
 await embedded.frameLocator('iframe').first().locator('#first_name').fill('Edited');await ui.locator('.form-field').filter({hasText:'First Name'}).getByText('Existing',{exact:true}).waitFor();
 await ui.close();await job.goto('https://job-boards.greenhouse.io/example/jobs/legacy');await worker.evaluate(()=>chrome.storage.session.set({qaTarget:'https://job-boards.greenhouse.io/example/jobs/legacy'}));
 ui=await popup();await ui.locator('.form-field').first().waitFor();await ui.locator('#fill-profile').selectOption('james');await ui.locator('#fill-fields:enabled').click();await ui.locator('.success').first().waitFor();assert.equal(await job.locator('#job_application_first_name').inputValue(),'James');
 await job.locator('#job_application_first_name').fill('');await new Promise(r=>setTimeout(r,2200));holdAccess=true;await ui.locator('#fill-fields:enabled').click();
 for(let i=0;i<50&&!releaseAccess;i++)await new Promise(r=>setTimeout(r,20));assert(releaseAccess);
 await ui.locator('#settings-tab').click();await ui.locator('#backend-disconnect').click();await ui.locator('#login-email').waitFor();holdAccess=false;await releaseAccess();await new Promise(r=>setTimeout(r,700));
 assert(await ui.locator('#application').isHidden());assert.equal(await ui.locator('.form-field').count(),0);assert.equal(await job.locator('#job_application_first_name').inputValue(),'');
 console.log('PASS: field discovery, hidden/file exclusion, profile previews, verified fills, no submission, manual controls, preserved answers, failed validation, delayed rejection, dynamic fields, empty/nonempty/error history, embedded forms, hidden/unrelated frames, legacy fields and sign-out during pending authorization.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
