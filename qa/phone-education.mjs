const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-phone-education-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://job-boards.greenhouse.io/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
// Exercise the embedded-form DOM fallback independently of native browser input.
await writeFile(ext+'/autofill.js',(await readFile(ext+'/autofill.js','utf8')).replace('const browserInput=snapshots.length===1&&snapshots[0].frameId===0;','const browserInput=false;'));
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://job-boards.greenhouse.io/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await c.route('https://job-boards.greenhouse.io/**',async r=>r.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse-selects.html','utf8')}));
 const job=await c.newPage();await job.goto('https://job-boards.greenhouse.io/example/jobs/1');
 const saves=[];const ui=await c.newPage();await ui.route('https://e-astra.duckdns.org/**',r=>{const path=new URL(r.request().url()).pathname;
  if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return r.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/openai/usage')return r.fulfill({json:{configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}}});
  if(path==='/health'||path==='/api/auth/logout')return r.fulfill({json:{ok:true}});
  if(path==='/applications/search')return r.fulfill({json:{state:'ready',company:'Example',since:'2026-09-11',results:[]}});
  if(path==='/applications/preferences')return r.fulfill({json:{}});
  if(path==='/profiles/save'){saves.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,sourceDigest:null}})}
  if(path==='/google/connections')return r.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });await ui.goto('chrome-extension://'+id+'/popup.html');
 await ui.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');tx.objectStore('profiles').put({id:'james',name:'James Han',title:'Engineer',location:'Toronto',email:'james@example.test',phone:'+1 416 555 0198',createdAt:1,education:[{institution:'Example University',degree:'BSc',fieldOfStudy:'Computer Science',gpa:'3.8',startDate:'2018',endDate:'2022',description:''},{institution:'Second University',degree:'MSc',fieldOfStudy:'Physics',gpa:'4.0',startDate:'2022',endDate:'2024',description:''}],workHistory:[]});tx.oncomplete=resolve});db.close()});
 await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();await ui.locator('.form-field').first().waitFor();
 assert.equal(await ui.locator('#form-fields input, #form-fields select, #form-fields textarea').count(),0);
 const field=name=>ui.locator('.form-field').filter({has:ui.locator('.form-field-name').filter({hasText:name})});
 assert.match(await field(/^Country/).locator('.field-value').textContent(),/Canada.*\+1/);assert.equal(await field(/^Phone/).locator('.field-value').textContent(),'4165550198');
 await ui.locator('#apply:enabled').click();await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);
 assert.equal(await job.locator('#phone').inputValue(),'4165550198');assert.equal(await job.locator('#country').inputValue(),'');assert.match(await job.locator('#country-holder .select__single-value').textContent(),/Canada/);
 assert.equal(await job.locator('.education--form').count(),2);assert.equal(await job.locator('.education--form').nth(0).locator('.select__single-value').allTextContents().then(a=>a.join('|')),"Example University|Bachelor's Degree|Computer Science");
 assert.equal(await job.locator('.education--form').nth(1).locator('.select__single-value').allTextContents().then(a=>a.join('|')),"Second University|Master's Degree|Physics");assert.equal(await job.locator('#gpa--1').inputValue(),'4.0');assert.equal(await ui.locator('.success').count(),13);
 assert.equal(await job.locator('#resume').evaluate(el=>el.files.length),0);assert.equal(await job.evaluate(()=>Boolean(window.submitted)),false);assert(await ui.locator('#history-section').isHidden());
 await ui.locator('#profile-tab').click();await ui.locator('.profile-edit').click();assert.equal(await ui.locator('#phone-country').inputValue(),'CA');assert.equal(await ui.locator('#phone').inputValue(),'4165550198');
 await ui.locator('#phone-country').selectOption('GB');await ui.locator('#phone').fill('020 7946 0018');await ui.locator('[data-education=fieldOfStudy]').first().fill('Physics');await ui.locator('#save').click();await ui.locator('.profile-edit').waitFor();
 assert.equal(saves[0].phoneCountry,'GB');assert.equal(saves[0].phoneCountryCode,'+44');assert.equal(saves[0].phone,'2079460018');assert.equal(saves[0].education[1].degree,'MSc');
 await ui.locator('#application-tab').click();await field(/^Country/).getByText('United Kingdom (+44)',{exact:true}).waitFor();await ui.locator('#apply:enabled').click();await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);assert.equal(await job.locator('#phone').inputValue(),'2079460018');assert.match(await job.locator('#country-holder .select__single-value').textContent(),/United Kingdom/);
 await ui.locator('#application').evaluate(el=>el.scrollTop=0);await ui.locator('body').screenshot({path:'docs/screenshots/greenhouse-autofill.png'});
 // A school with no matching option must never receive a success mark from its search text.
 await ui.locator('#profile-tab').click();await ui.locator('.profile-edit').click();await ui.locator('[data-education=institution]').first().fill('Unknown University');await ui.locator('#save').click();await ui.locator('.profile-edit').waitFor();await ui.locator('#application-tab').click();await ui.locator('#apply:enabled').click();await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);
 assert.equal(await field(/^School/).first().locator('.success').count(),0);assert.match(await field(/^School/).first().textContent(),/No unique matching option/);
 // Manual answers are kept; a mismatching manually chosen country prevents a wrong national number.
 await job.evaluate(()=>{const selected=document.querySelector('#country-holder .select__single-value');selected.innerHTML='<span class="iti__flag iti__ca"></span>Canada +1';document.querySelector('#phone').value=''});await new Promise(r=>setTimeout(r,2200));await ui.locator('#apply:enabled').click();await ui.waitForFunction(()=>!document.querySelector('#fill-profile').disabled);assert.equal(await job.locator('#phone').inputValue(),'');
 await ui.reload();await ui.locator('#profile-tab').click();await ui.locator('.profile-edit').click();assert.equal(await ui.locator('#phone-country').inputValue(),'GB');assert.equal(await ui.locator('#phone').inputValue(),'2079460018');
 await ui.locator('#cancel-profile').click();await job.reload();await job.evaluate(()=>window.optionDelay=2000);await ui.locator('#application-tab').click();await ui.locator('#application-tab').click();await ui.locator('#apply:enabled').click();
 await job.waitForFunction(()=>document.querySelector('#country').getAttribute('aria-expanded')==='true');await ui.locator('#settings-tab').click();await ui.locator('#backend-disconnect').click();await ui.locator('#login-email').waitFor();await new Promise(r=>setTimeout(r,2300));assert.equal(await job.locator('#first_name').inputValue(),'');assert.equal(await job.locator('#phone').inputValue(),'');
 console.log('PASS: read-only values, shared calling code, split national phone, selected dropdown values, degree aliases, repeated education, GPA, profile edits/storage/reload, missing options, mismatched existing country and sign-out during dropdown selection.');
}finally{await c.close();await rm(temp,{recursive:true,force:true})}
