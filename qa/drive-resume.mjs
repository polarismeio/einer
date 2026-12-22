// Template selection and failed tailoring must never attach a baseline/incorrect resume.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdir,mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
await writeFile(ext+'/einer-personal-revision.txt','a'.repeat(34)+'b07f29\n');
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'winter@astra.ai',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'winter@astra.ai'};
  if(path==='/openai/usage')return {configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume/download')return {id:'baseline',name:'Resume.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  if(path==='/drive/resume/choose-folder')return {url:'https://accounts.google.com/o/oauth2/v2/auth?allow_folder_selection=true'};
  if(path==='/drive/resume')return {connected:true,file:{id:'template',name:'template.docs',mimeType:'application/vnd.google-apps.document'}};
  if(path==='/resume/tailor'){if(!JSON.parse(file).legacyProfile)throw Error('Expected original profile');globalThis.starts=(globalThis.starts||0)+1;if(globalThis.mode==='hold')await new Promise(resolve=>globalThis.releaseResume=resolve);if(globalThis.mode==='delay')await new Promise(r=>setTimeout(r,2000));return {id:globalThis.second?'task2':'task',state:['invalid','success'].includes(globalThis.mode)?'complete':'failed',message:'Fixture generation failure'};}
  if(path==='/resume/tailor/download'&&JSON.parse(file).id!==(globalThis.second?'task2':'task'))throw Error('Wrong download task');
  if(path==='/resume/tailor/download'&&globalThis.pauseDownload)await new Promise(resolve=>globalThis.resumeDownload=resolve);
  if(path==='/resume/tailor/download')return {id:globalThis.second?'pdf2':'pdf',name:globalThis.wrongProfile?'Other.pdf':'Jane.pdf',mimeType:'application/pdf',size:12,base64:btoa(globalThis.mode==='success'?(globalThis.second?'%PDF-second!':'%PDF-fixture'):'not a resume')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
// Use Chrome's native filename handling rather than Playwright's random download IDs.
await mkdir(temp+'/browser/Default',{recursive:true});
await mkdir(temp+'/downloads',{recursive:true});
await writeFile(temp+'/browser/Default/Preferences',JSON.stringify({download:{default_directory:temp+'/downloads',prompt_for_download:false}}));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 await c.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:'<title>Engineer at Example</title><h1>Engineer at Example</h1><div class="job__description">Build Python APIs with FastAPI and MongoDB. Work with a team of engineers on reliable services and maintain production infrastructure on AWS.</div><form id="application-form"><label>First name<input id="first_name"></label><label for="resume">Resume/CV</label><input id="resume" type="file"><label for="cover">Cover letter</label><input id="cover" type="file"><button>Submit</button></form>'}));
 const job=await c.newPage();
 const protocol=await c.newCDPSession(job);
 await protocol.send('Browser.setDownloadBehavior',{behavior:'default'});
 await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.waitForFunction(()=>document.querySelector('#personal-build').textContent==='vb07f29');
 assert.equal(await ui.locator('body > footer#personal-build').isVisible(),true);
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.locator('#settings-tab').click();await ui.waitForFunction(()=>document.querySelector('#resume-file').textContent==='template.docs');
 await ui.evaluate(()=>{chrome.tabs.create=async({url})=>globalThis.chosenUrl=url;});
 await ui.locator('#resume-folder').click();
 await ui.waitForFunction(()=>globalThis.chosenUrl?.includes('allow_folder_selection=true'));
 assert.equal(await ui.locator('#resume-download,#resume-attach').count(),0);
 if(!process.env.EINER_SKIP_SCREENSHOTS)await ui.locator('#resume-controls').screenshot({path:process.cwd()+'/docs/screenshots/resume-template.png'});
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane',email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://job-boards.greenhouse.io/*'}))[0].id);
 await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},files:['greenhouse-form.js']}),tabId);
 const [snapshot]=await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>einerGreenhouse.scan()}),tabId);
 const message={type:'einer-tailored-apply',tabId,documentId:snapshot.documentId,frameId:0,topUrl:job.url(),url:job.url(),profileId:'jane',request:{url:job.url(),documentKey:snapshot.result.documentKey,owner:'jane',values:{'firstName:0':{value:'Jane'}},count:0}};
 await job.bringToFront();
 const denied=await ui.evaluate(message=>chrome.runtime.sendMessage({...message,downloadAllowed:false}),message);
 assert.match(denied.error,/Allow downloads/);assert.equal(await job.locator('#first_name').inputValue(),'Jane');
 assert.equal(await worker.evaluate(()=>globalThis.starts||0),0);
 await job.locator('#first_name').fill('');
 await worker.evaluate(()=>globalThis.mode='hold');
 const failure=ui.evaluate(message=>chrome.runtime.sendMessage(message),message);
 await job.waitForFunction(()=>document.querySelector('#first_name').value==='Jane');
 await worker.evaluate(()=>{if(!globalThis.releaseResume)throw Error('Generation must start before field completion');globalThis.releaseResume();});
 let result=await failure;assert(!result.ok);assert.match(result.error,/Fixture generation failure/);assert.equal(await job.locator('#first_name').inputValue(),'Jane');
 await worker.evaluate(()=>globalThis.mode='invalid');result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),message);assert.match(result.error,/Invalid generated resume/);
 await job.locator('#resume').setInputFiles({name:'Existing.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-existing')});
 const before=await worker.evaluate(()=>globalThis.starts);result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),message);assert(result.ok,result.error);assert.equal(await worker.evaluate(()=>globalThis.starts),before);
 await job.locator('#resume').setInputFiles([]);
 const waitForStart=async count=>{
  for(let i=0;i<200;i++){
   if(await worker.evaluate(()=>globalThis.starts)>count)return;
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('The resume request did not start during Apply.');
 };
 await worker.evaluate(()=>globalThis.mode='delay');const pending=ui.evaluate(message=>chrome.runtime.sendMessage(message),message);await waitForStart(before);await ui.bringToFront();result=await pending;assert.match(result.error,/Fixture generation failure/);
 await job.bringToFront();const changed=ui.evaluate(message=>chrome.runtime.sendMessage(message),message);await waitForStart(before+1);await worker.evaluate(tabId=>chrome.storage.session.set({['fill-profile:'+tabId]:'other-profile'}),tabId);result=await changed;assert.match(result.error,/selected profile changed/);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);assert.equal(await job.locator('#cover').evaluate(el=>el.files.length),0);assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,0);
 await worker.evaluate(async tabId=>{globalThis.mode='success';await chrome.storage.session.remove('fill-profile:'+tabId);},tabId);
 await job.evaluate(()=>{
  const el=document.querySelector('#resume');
  const group=document.createElement('div');group.className='file-upload';group.setAttribute('aria-labelledby','upload-label-resume');
  el.replaceWith(group);group.append(el);
  document.addEventListener('change',event=>{
   if(event.target.id!=='resume')return;
   const name=event.target.files[0].name;window.upload=event.target.files[0].text();
   group.innerHTML='<div role="progressbar"></div>';
   setTimeout(()=>{group.innerHTML='<div class="file-upload__filename"><span></span><button type="button">Remove file</button></div>';group.querySelector('span').textContent=name;},800);
  });
 });
 result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),message);
 assert(result.ok,result.error);
 assert.equal(await job.locator('.file-upload__filename span').textContent(),'Jane.pdf');
 assert.equal(await job.locator('#cover').evaluate(el=>el.files.length),0);
 assert.equal((await worker.evaluate(()=>chrome.downloads.search({})))[0].state,'complete');
 assert.equal(await job.evaluate(()=>window.upload),'%PDF-fixture');
 const starts=await worker.evaluate(()=>globalThis.starts);
 await job.locator('#first_name').fill('Manual edit');
 result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),message);
 assert(result.ok,result.error);
 assert.equal(await worker.evaluate(()=>globalThis.starts),starts);
 assert.equal(await job.locator('#first_name').inputValue(),'Manual edit');
 assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,1);
 // Another job, identical profile name and PDF size, different bytes.
 await job.goto('https://job-boards.greenhouse.io/example/jobs/2');
 await job.evaluate(()=>{document.querySelector('h1').textContent='Developer at Example';});
 await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},files:['greenhouse-form.js']}),tabId);
 const [next]=await worker.evaluate(tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>einerGreenhouse.scan()}),tabId);
 const second={...message,topUrl:job.url(),url:job.url(),documentId:next.documentId,request:{...message.request,url:job.url(),documentKey:next.result.documentKey,values:{}}};
 await worker.evaluate(()=>{globalThis.second=true;globalThis.wrongProfile=true;});
 result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),second);
 assert.match(result.error,/does not match the selected profile/);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);
 await worker.evaluate(()=>globalThis.wrongProfile=false);
 result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),second);
 assert(result.ok,result.error);
 assert.deepEqual(await job.locator('#resume').evaluate(async el=>[el.files[0].name,await el.files[0].text()]),['Jane.pdf','%PDF-second!']);
 const downloads=await worker.evaluate(()=>chrome.downloads.search({}));
 assert.equal(downloads.length,2);
 const copies=await Promise.all(downloads.map(async item=>[
  item.filename.replaceAll('\\','/').split('/').slice(-4).join('/'),await readFile(item.filename,'utf8')
 ]));
 assert.deepEqual(Object.fromEntries(copies),{
  'Einer/Jane/Example-Engineer/Jane.pdf':'%PDF-fixture',
  'Einer/Jane/Example-Developer/Jane.pdf':'%PDF-second!'
 });
 await job.locator('#resume').setInputFiles([]);
 // A repeat click must stop without touching the page or starting a generation.
 await job.locator('#first_name').fill('');
 const priorStarts=await worker.evaluate(()=>globalThis.starts);
 result=await ui.evaluate(message=>chrome.runtime.sendMessage(message),second);
 assert(result.ok,result.error);
 assert.equal(result.existing,true);
 assert.equal(await job.locator('#first_name').inputValue(),'');
 assert.equal(await worker.evaluate(()=>globalThis.starts),priorStarts);
 assert.match(await worker.evaluate(async id=>(await chrome.storage.session.get('tailor-result:'+id))['tailor-result:'+id].message,tabId),/already exists/);
 assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,2);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);
 // The manual check should stop before injecting a reader, even if the description is now absent.
 const skip=await ui.evaluate(async({tabId,url})=>{
  const {generateResume}=await import('./manual-resume.js');
  const run=chrome.scripting.executeScript;
  chrome.scripting.executeScript=async()=>{throw Error('Unexpected reading of job description');};
  try{return await generateResume({tabId,url,profile:{id:'jane',name:'Jane'},current:()=>true,progress:()=>{}});}
  finally{chrome.scripting.executeScript=run;}
 },{tabId,url:job.url()});
 assert.equal(skip.existing,true);
 const older=await ui.evaluate(async()=>{
  const {findByHeading}=await import('./resume-downloads.js');
  return findByHeading({name:'Jane'},{company:'Example',title:'Developer'});
 });
 assert.equal(older?.downloadId,downloads.find(item=>item.filename.includes('Example-Developer')).id);
 assert(!older.fileId);
 console.log('PASS: build suffix, download check before extraction, repeat Apply stops without filling or uploading.');
 await job.locator('#resume').setInputFiles([]);
 const old=downloads.find(item=>item.filename.includes('Example-Developer'));
 await worker.evaluate(id=>chrome.downloads.removeFile(id),old.id);
 await worker.evaluate(()=>globalThis.pauseDownload=true);
 const changing=ui.evaluate(message=>chrome.runtime.sendMessage(message),second);
 for(let i=0;i<100&&!await worker.evaluate(()=>!!globalThis.resumeDownload);i++)await job.waitForTimeout(100);
 await job.evaluate(()=>document.querySelector('.job__description').append(' Updated job details.'));
 await worker.evaluate(()=>globalThis.resumeDownload());
 assert.match((await changing).error,/Job posting changed/);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);
 const direct=await ui.evaluate(()=>chrome.runtime.sendMessage({type:'einer-resume-save',profileId:'jane',fileId:'baseline'}));
 assert(direct.ok,direct.error);
 const baseline=await worker.evaluate(async()=>(await chrome.downloads.search({})).find(item=>item.filename.endsWith('Resume.pdf')));
 assert.match(baseline.filename.replaceAll('\\','/'),/\/Einer\/Jane\/Resume\.pdf$/);
 console.log('PASS: direct Drive save uses the same profile folder.');
 console.log('PASS: posting edits at the same URL stop attachment.');
 console.log('PASS: separate company and position folders with profile filenames, correct attached bytes for each job, wrong profile blocked.');
 console.log('PASS: generated PDF downloaded and confirmed by the Greenhouse widget.');
 console.log('PASS: template Settings, generation failure, invalid PDF, existing resume preservation, tab switching and profile-change protection.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
