const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-edit-'),ext=process.cwd()+'/dist';
await writeFile(temp+'/profile.pdf','%PDF-fixture');
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const p=await c.newPage();
 let fail=false,hold=false,release;const saves=[];
 const defaults={usPerson:'Yes',citizenship:'Yes',workAuthorization:'Yes',compensation:'',referral:'N/A',hispanic:'No',sponsorship:'Yes',gender:'Man',race:'East Asian',orientation:'Decline',disability:'No',veteran:'No'};
 const education={institution:'Example University',degree:'BSc',fieldOfStudy:'Computing',gpa:'3.8',startDate:'2018',endDate:'2022',description:'Honors'};
 const workHistory=[{company:'Example',title:'Engineer',location:'Berlin',startDate:'2022',endDate:'Present',description:'Robotics'}];
 await p.route('https://e-astra.duckdns.org/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login')return route.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return route.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/applications/preferences'){
   if(hold)await new Promise(resolve=>{release=resolve;});
   return route.fulfill({json:defaults});
  }
  if(path==='/health')return route.fulfill({json:{ok:true}});
  if(path==='/linkedin-pdfs/openai')return route.fulfill({json:{fullName:'Jane Doe',title:'Engineer',location:'Berlin',phone:'123',email:'jane@example.test',linkedinUrl:'https://www.linkedin.com/in/jane-example',workHistory,education:[education]}});
  if(path==='/profiles/save'){
   if(fail)return route.fulfill({status:503,json:{detail:'Server unavailable; retry.'}});
   const data=route.request().postDataJSON();saves.push(data);return route.fulfill({json:{ok:true,sourceDigest:data.sourceDigest||'c'.repeat(64)}});
  }
  if(path==='/google/connections')return route.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return route.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return route.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });
 await p.goto(new URL('popup.html',w.url()).href);await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#add').click();await p.locator('#linkedin-export').setInputFiles(temp+'/profile.pdf');await p.waitForFunction(()=>document.querySelector('#name').value==='Jane Doe');await p.locator('#save').click();await p.locator('.profile-edit').waitFor();
 const original=structuredClone(saves[0]);
 assert.deepEqual(original.applicationAnswers,{...defaults,workArrangement:'Remote',residencyState:'',contractNA:'All companies',location:'Auto',transgender:''});
 defaults.race='Decline';
 assert(await p.locator('.profile-details').isHidden());
 await p.locator('.profile-disclosure summary').focus();await p.keyboard.press('Enter');
 assert(await p.locator('.profile-details').isVisible());
 assert.match(await p.locator('.profile-details').textContent(),/jane@example.test/);
 await p.locator('.profile-disclosure summary').click();assert(await p.locator('.profile-details').isHidden());
 assert(await p.locator('.profile-edit').evaluate(el=>el.nextElementSibling.classList.contains('profile-delete')));
 await p.locator('.profile-edit').click();assert(await p.locator('#pdf-drop').isHidden());assert.equal(await p.locator('#phone').inputValue(),'123');assert.equal(await p.locator('#email').inputValue(),'jane@example.test');assert.equal(await p.locator('#linkedin-url').inputValue(),'https://www.linkedin.com/in/jane-example');
 await p.locator('#name').fill('Canceled');await p.locator('#cancel-profile').click();assert.equal(saves.length,1);await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 await p.locator('.profile-edit').click();await p.locator('#name').fill('Jane Updated');await p.locator('#title').fill('Senior Engineer');await p.locator('#location').fill('London');await p.locator('#phone').fill('456');await p.locator('#email').fill('updated@example.test');await p.locator('#linkedin-url').fill('https://www.linkedin.com/in/updated-example');await p.locator('[data-education=gpa]').fill('3.9');
 await p.locator('#city').fill('London');
 await p.locator('#application-answers summary').click();
 assert.equal(await p.locator('#answer-transgender').inputValue(),'');
 assert.equal(await p.locator('#answer-race').inputValue(),'East Asian');
 assert.equal(await p.locator('#answer-usPerson').inputValue(),'Yes');
 await p.locator('#answer-usPerson').selectOption('No');
 assert.equal(await p.locator('#answer-citizenship').inputValue(),'Yes');
 await p.locator('#answer-citizenship').selectOption('No');
 assert.equal(await p.locator('#answer-workAuthorization').inputValue(),'Yes');
 assert.equal(await p.locator('#answer-hispanic').inputValue(),'No');
 assert.equal(await p.locator('#answer-veteran').inputValue(),'No');
 assert.equal(await p.locator('#answer-workArrangement').inputValue(),'Remote');
 await p.locator('#answer-workArrangement').selectOption('Hybrid');
 await p.locator('#answer-referral').fill('Taylor');
 await p.locator('#answer-compensation').fill('$155,000');
 await p.locator('#answer-hispanic').selectOption('Decline');
 await p.locator('#answer-veteran').selectOption('');
 await p.locator('#answer-residencyState').selectOption('CA');
 assert.equal(await p.locator('#contract-mode').inputValue(),'All companies');
 assert(await p.locator('#contract-na').isHidden());
 await p.locator('#contract-mode').selectOption('custom');
 await p.locator('#contract-na').fill('Maven Clinic; Example');
 await p.locator('#answer-sponsorship').selectOption('No');
 if(process.env.EINER_ANSWER_SCREENSHOT){
  await p.locator('#application-answers').evaluate(el=>el.scrollIntoView({block:'start'}));
  await p.locator('body').screenshot({path:process.env.EINER_ANSWER_SCREENSHOT});
 }
 await p.locator('#answer-gender').selectOption('Decline');
 assert.equal(await p.locator('#project-examples').count(),0);
 fail=true;await p.locator('#save').click();await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Server unavailable'));assert.equal(await p.locator('#name').inputValue(),'Jane Updated');assert.equal(saves.length,1);
 fail=false;await p.locator('#save').click();await p.getByRole('heading',{name:'Jane Updated'}).waitFor();
 assert.equal(saves[1].applicationAnswers.usPerson,'No');
 assert.equal(saves[1].applicationAnswers.citizenship,'No');
 assert.equal(saves[1].applicationAnswers.workAuthorization,'Yes');
 assert.equal(saves[1].city,'London');
 assert.equal(saves[1].applicationAnswers.compensation,'155000');
 assert.equal(saves[1].applicationAnswers.referral,'Taylor');
 assert.equal(saves[1].applicationAnswers.hispanic,'Decline');
 assert.equal(saves[1].applicationAnswers.veteran,'');
 assert.equal(saves[1].applicationAnswers.sponsorship,'No');
 assert(!('projectExamples' in saves[1]));
 assert.equal(saves[1].email,'updated@example.test');assert.equal(saves[1].linkedinUrl,'https://www.linkedin.com/in/updated-example');assert.equal(saves[1].id,original.id);assert.equal(saves[1].sourceDigest,original.sourceDigest);assert.deepEqual(saves[1].workHistory,workHistory);assert.equal(saves[1].education[0].description,'Honors');assert.equal(saves[1].education[0].gpa,'3.9');
 await p.reload();await p.getByRole('heading',{name:'Jane Updated'}).waitFor();assert.equal(await p.locator('.profile-card').count(),1);assert.match(await p.locator('.profile-card').textContent(),/456/);
 if(process.env.EINER_UPDATE_SCREENSHOT){await p.locator('.profile-card').hover();await p.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/profiles.png'});}
 await p.locator('.profile-edit').click();
 assert.equal(await p.locator('#answer-usPerson').inputValue(),'No');
 assert.equal(await p.locator('#answer-workArrangement').inputValue(),'Hybrid');
 assert.equal(await p.locator('#city').inputValue(),'London');
 assert.equal(await p.locator('#answer-residencyState').inputValue(),'CA');
 assert.equal(await p.locator('#contract-na').inputValue(),'Maven Clinic; Example');
 assert.equal(await p.locator('#answer-sponsorship').inputValue(),'No');
 assert.equal(await p.locator('#answer-gender').inputValue(),'Decline');
 assert.equal(await p.locator('#project-examples').count(),0);
 await p.locator('#cancel-profile').click();
 // Simulate a pre-server browser record and confirm editing passes its original identity.
 await p.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');const store=tx.objectStore('profiles');const r=store.getAll();r.onsuccess=()=>{const profile=r.result[0];delete profile.sourceDigest;delete profile.serverSaved;store.put(profile)};tx.oncomplete=resolve});db.close()});
 await p.reload();await p.locator('.profile-edit').click();await p.locator('#name').fill('Legacy Updated');await p.locator('#save').click();await p.getByRole('heading',{name:'Legacy Updated'}).waitFor();assert.equal(saves[2].legacyIdentity.fullName,'Jane Updated');
 const records=await p.evaluate(async()=>{return (await import('./store.js')).listProfiles()});assert.equal(records[0].sourceDigest,'c'.repeat(64));assert.equal(records[0].serverSaved,true);
 await p.locator('#add').click();await p.locator('#name').fill('Second Profile');await p.locator('#title').fill('Engineer');await p.locator('#location').fill('Paris');await p.locator('#save').click();await p.getByRole('heading',{name:'Second Profile'}).waitFor();
 assert.equal(await p.locator('.profile-disclosure').count(),2);
 assert.deepEqual(saves[3].applicationAnswers,{...defaults,workArrangement:'Remote',residencyState:'',contractNA:'All companies',location:'Auto',transgender:''});
 const profiles=await p.evaluate(async()=> (await import('./store.js')).listProfiles());
 assert.deepEqual(profiles.find(pr=>pr.id===original.id).applicationAnswers,saves[1].applicationAnswers);
 assert.deepEqual(profiles.find(pr=>pr.id!==original.id).applicationAnswers,saves[3].applicationAnswers);
 await p.locator('.profile-disclosure summary').first().click();assert(await p.locator('.profile-details').first().isVisible());assert(await p.locator('.profile-details').nth(1).isHidden());
 // Changing an answer during a delayed defaults request must win, even when saving immediately.
 hold=true;
 await p.locator('#add').click();
 await p.locator('#name').fill('Third Profile');
 await p.locator('#title').fill('Engineer');
 await p.locator('#location').fill('Dublin');
 await p.locator('#application-answers summary').click();
 await p.locator('#answer-sponsorship').selectOption('No');
 await p.locator('#save').click();
 await p.waitForFunction(()=>document.querySelector('#save').disabled);
 assert.equal(saves.length,4);
 release();
 await p.getByRole('heading',{name:'Third Profile'}).waitFor();
 assert.deepEqual(saves[4].applicationAnswers,{...defaults,workArrangement:'Remote',residencyState:'',contractNA:'All companies',location:'Auto',transgender:'',sponsorship:'No'});
 console.log('PASS: independent answer copies, delayed defaults, email/LinkedIn extraction and editing, collapsed defaults, keyboard toggle, independent cards; edit icon placement, prefilled fields, cancel, failed-save recovery, same ID/PDF/work history, persisted edits, legacy source linkage.');
} finally {await c.close();await rm(temp,{recursive:true,force:true});}
