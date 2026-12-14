// Offline hosted Zoho Recruit form with simulated Astra responses and file selection.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://simplesolutions.zohorecruit.com/*');
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume/choose-folder')return {url:'https://accounts.google.com/o/oauth2/v2/auth?allow_folder_selection=true'};
  if(path==='/drive/resume')return {connected:true,file:{id:'template',name:'template.docs',mimeType:'application/vnd.google-apps.document'}};
  if(path==='/applications/preferences')return {gender:'Man',orientation:'Decline',race:'East Asian',veteran:'No',disability:'No',sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'};
  if(path==='/applications/questions'){globalThis.asked=JSON.parse(file).questions;return {answers:globalThis.asked.map((_,i)=>'Fixture answer '+i)};}
  if(path==='/applications/map-questions')return {keys:JSON.parse(file).labels.map(()=> 'manual')};
  if(path==='/applications/compensation')return {midpoint:250000};
  if(path==='/resume/tailor'){globalThis.posting=JSON.parse(file);globalThis.starts=(globalThis.starts||0)+1;return {id:'task',state:'complete'};}
  if(path==='/resume/tailor/download')return {id:'pdf',name:'Jane Test.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,downloadsPath:temp+'/downloads',args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();

 const start='https://simplesolutions.zohorecruit.com/jobs/Careers/441940000108749132/AI-Software-Engineer-Remote';
 const heading='<h1 class="job_detil">AI Software Engineer - Remote</h1><share-job cx-prop-company-name="Simple Solutions"></share-job>';
 const sample='<career-website-detail>'+heading+'<div id="cw-rich-description">'+'Build production services. '.repeat(10)+'</div><div id="detail-page-applybtn"><button>Interested</button></div></career-website-detail>';
 const fields=['First_Name','Last_Name','Email','Street','Zip_Code','City','State','Country','LinkedIn__s'];
 const parser=process.env.EINER_ZOHO_FALLBACK?'':'<portal-easy-resume-component cx-prop-job-id="441940000108749132"><div data-zcqa="easy_apply"><input type=file name="rec-easyresume_file"></div><div class="crc-resume-progress disN">Resume parsed successfully.</div><span data-zcqa="cw-resume-uploaded-name"></span></portal-easy-resume-component>';
 const form='<career-website-detail>'+heading+'<portal-manual-apply id="441940000108749132">'+parser+'<form>'+
  fields.map(key=>'<div data-zcqa="rec_'+key+'"><lyte-dropdown><input type=text></lyte-dropdown></div>').join('')+
  '<crux-phone-component data-zcqa="rec_Mobile">(+1)<input placeholder="Search"><input name="rec-form_123"></crux-phone-component>'+
  '<input type=file><rec-file-upload-component data-zcqa="rec_RESUME"><input type=file hidden></rec-file-upload-component>'+
  '<div data-zcqa="rec_$Captcha"><input></div><button>Submit</button></form></portal-manual-apply></career-website-detail>';
 const replay=process.env.EINER_ZOHO_REPLAY;
 const body=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; form-action 'none'"><body></body>`;
 await job.route('**/*',r=>r.request().url()===start&&r.request().method()==='GET'?r.fulfill({contentType:'text/html; charset=utf-8',body}):r.abort());
 await job.goto(start);
 await job.evaluate(([posting,application,fail])=>{
  function show(html){
   const root=new DOMParser().parseFromString(html,'text/html').querySelector('career-website-detail');
   root.querySelectorAll('script,iframe').forEach(el=>el.remove());
   document.body.replaceChildren(root);
  }
  show(posting);
  window.order=[];
  document.addEventListener('input',e=>{
   if(e.target.type!=='file'&&!window.order.includes('fill'))window.order.push('fill');
  });
  document.addEventListener('change',e=>{
   if(e.target.type!=='file')return;
   window.order.push(e.target.name||'attachment');
   if(e.target.name!=='rec-easyresume_file')return;
   const name=e.target.files[0].name;
   e.target.value='';
   setTimeout(()=>{
    if(fail){
     e.target.setAttribute('aria-invalid','true');
     return;
    }
    const first=document.querySelector('[data-zcqa=rec_First_Name] input');
    const replacement=first.cloneNode();
    replacement.value='Imported';
    first.replaceWith(replacement);
    document.querySelector('[data-zcqa=cw-resume-uploaded-name]').textContent=name;
    document.querySelector('.crc-resume-progress').classList.remove('disN');
    window.order.push('parsed');
   },650);
  });
  document.addEventListener('submit',e=>{window.sent=true;e.preventDefault();});
  document.querySelector('#detail-page-applybtn button').onclick=e=>{e.preventDefault();setTimeout(()=>show(application),200);};
 },replay?[await readFile('/tmp/zoho-posting.html','utf8'),await readFile('/tmp/zoho-form.html','utf8')]:[sample,form,!!process.env.EINER_ZOHO_ERROR]);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'jane',name:'Jane Test',phoneCountry:'US',phoneCountryCode:'+1',phone:'5125550100',linkedinUrl:'https://www.linkedin.com/in/einer-test-example/',location:'Seattle, WA, United States',city:'Seattle',addressLine:'100 Test Ave',postalCode:'02108',applicationAnswers:{sponsorship:'No',residencyState:'CA',hispanic:'No',gender:'Man',race:'East Asian'},email:'jane@example.test',education:[],workHistory:[]});tx.oncomplete=resolve});db.close();});
 const tabId=await worker.evaluate(async()=>(await chrome.tabs.query({url:'https://simplesolutions.zohorecruit.com/*'}))[0].id);
 await job.bringToFront();await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
 await ui.waitForFunction(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document.querySelector('#fill-profile')?.value==='jane'&&!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').disabled);
 assert.equal(job.url(),start);
 assert(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#submit-application').hidden));
 await ui.evaluate(()=>{const p=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'));p.chrome.permissions.request=async()=>true;p.document.querySelector('#apply').click()});
 async function waitForApply(){
  let result;
  for(let i=0;i<250;i++){
   await job.waitForTimeout(150);
   result=await worker.evaluate(async id=>(await chrome.storage.session.get('tailor-result:'+id))['tailor-result:'+id],tabId);
   if(result&&result.status!=='running')break;
  }
  assert(result,'Apply did not start');
  if(process.env.EINER_ZOHO_ERROR){
   assert.equal(result.status,'error');
   assert.match(result.message,/import error/);
   assert.deepEqual(await job.evaluate(()=>window.order),['rec-easyresume_file']);
   return null;
  }
  assert.equal(result.status,'complete',result.message);
  return result;
 }
 if(process.env.EINER_ZOHO_ERROR){
  await waitForApply();console.log('Import failure stopped fill');
 }else{
 const result=await waitForApply();
 assert.equal(result.url,start);

 const posting=await worker.evaluate(()=>globalThis.posting);
 assert.equal(posting.company,'Simple Solutions');
 assert.equal(posting.title,'AI Software Engineer - Remote');
 assert(posting.description.length>100);
 for(const [key,value] of Object.entries({First_Name:parser?'Imported':'Jane',Last_Name:'Test',Email:'jane@example.test',Street:'100 Test Ave',City:'Seattle',State:'WA',Zip_Code:'02108',Country:'United States',LinkedIn__s:'https://www.linkedin.com/in/einer-test-example/'}))
  assert.equal(await job.locator('[data-zcqa="rec_'+key+'"] input:visible').first().inputValue(),value,key);
 assert.match(await job.locator('[data-zcqa=rec_Mobile] input[name^="rec-form_"]').first().inputValue(),/512/);
 assert.deepEqual(await job.evaluate(()=>window.order),parser?['rec-easyresume_file','parsed','fill']:['attachment','fill']);
 if(parser){
  assert.match(result.message,/imported/);
  assert.equal(await job.locator('[data-zcqa=cw-resume-uploaded-name]').textContent(),'Jane Test.pdf');
 }else assert.equal(await job.locator('[data-zcqa=rec_RESUME] input[type=file]').evaluate(el=>el.files[0]?.name),'Jane Test.pdf');
 assert.equal(await job.evaluate(()=>[...document.querySelectorAll('input[type=file]')].filter(el=>el.files.length).length),parser?0:1);
 assert.equal(await job.evaluate(()=>[...document.querySelectorAll('[data-zcqa="rec_$Captcha"] input,crux-phone-component input[placeholder^=Search]')].some(el=>!!el.value)),false);
 await job.locator('[data-zcqa=rec_First_Name] input:visible').fill('Edited');
 await worker.evaluate(id=>chrome.storage.session.remove('tailor-result:'+id),tabId);
 await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#apply').disabled));
 await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
 await waitForApply();
 assert.equal(await job.locator('[data-zcqa=rec_First_Name] input:visible').inputValue(),'Edited');
 assert.equal(await worker.evaluate(()=>globalThis.starts),1);
 assert.equal(await job.evaluate(()=>window.sent),undefined);

 await job.evaluate(()=>history.replaceState(null,'',location.pathname.replace('441940000108749132','12345')));
 assert.equal(await worker.evaluate(async tabId=>(await chrome.scripting.executeScript({target:{tabId},func:()=>globalThis.einerGreenhouse.scan().fields.length}))[0].result,tabId),0);
 console.log('Zoho Recruit passed',replay?'rendered posting':'fixture');
 }
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
