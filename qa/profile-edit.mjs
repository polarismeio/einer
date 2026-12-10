const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-edit-'),ext=process.cwd()+'/dist';
await writeFile(temp+'/profile.pdf','%PDF-fixture');
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const p=await c.newPage();
 let fail=false;const saves=[];
 const education={institution:'Example University',degree:'BSc',fieldOfStudy:'Computing',gpa:'3.8',startDate:'2018',endDate:'2022',description:'Honors'};
 const workHistory=[{company:'Example',title:'Engineer',location:'Berlin',startDate:'2022',endDate:'Present',description:'Robotics'}];
 await p.route('http://127.0.0.1:8765/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login')return route.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return route.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/health')return route.fulfill({json:{ok:true}});
  if(path==='/linkedin-pdfs/openai')return route.fulfill({json:{fullName:'Jane Doe',title:'Engineer',location:'Berlin',phone:'123',workHistory,education:[education]}});
  if(path==='/profiles/save'){
   if(fail)return route.fulfill({status:503,json:{detail:'Server unavailable; retry.'}});
   const data=route.request().postDataJSON();saves.push(data);return route.fulfill({json:{ok:true,sourceDigest:data.sourceDigest||'c'.repeat(64)}});
  }
  throw Error(path);
 });
 await p.goto(new URL('popup.html',w.url()).href);await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#add').click();await p.locator('#linkedin-export').setInputFiles(temp+'/profile.pdf');await p.waitForFunction(()=>document.querySelector('#name').value==='Jane Doe');await p.locator('#save').click();await p.locator('.profile-edit').waitFor();
 const original=structuredClone(saves[0]);
 assert(await p.locator('.profile-edit').evaluate(el=>el.nextElementSibling.classList.contains('profile-delete')));
 await p.locator('.profile-edit').click();assert(await p.locator('#pdf-drop').isHidden());assert.equal(await p.locator('#phone').inputValue(),'123');
 await p.locator('#name').fill('Canceled');await p.locator('#cancel-profile').click();assert.equal(saves.length,1);await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 await p.locator('.profile-edit').click();await p.locator('#name').fill('Jane Updated');await p.locator('#title').fill('Senior Engineer');await p.locator('#location').fill('London');await p.locator('#phone').fill('456');await p.locator('[data-education=gpa]').fill('3.9');
 fail=true;await p.locator('#save').click();await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Server unavailable'));assert.equal(await p.locator('#name').inputValue(),'Jane Updated');assert.equal(saves.length,1);
 fail=false;await p.locator('#save').click();await p.getByRole('heading',{name:'Jane Updated'}).waitFor();
 assert.equal(saves[1].id,original.id);assert.equal(saves[1].sourceDigest,original.sourceDigest);assert.deepEqual(saves[1].workHistory,workHistory);assert.equal(saves[1].education[0].description,'Honors');assert.equal(saves[1].education[0].gpa,'3.9');
 await p.reload();await p.getByRole('heading',{name:'Jane Updated'}).waitFor();assert.equal(await p.locator('.profile-card').count(),1);assert.match(await p.locator('.profile-card').textContent(),/456/);
 if(process.env.EINER_UPDATE_SCREENSHOT){await p.locator('.profile-card').hover();await p.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/profiles.png'});}
 // Simulate a pre-server browser record and confirm editing passes its original identity.
 await p.evaluate(async()=>{const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});await new Promise(resolve=>{const tx=db.transaction('profiles','readwrite');const store=tx.objectStore('profiles');const r=store.getAll();r.onsuccess=()=>{const profile=r.result[0];delete profile.sourceDigest;delete profile.serverSaved;store.put(profile)};tx.oncomplete=resolve});db.close()});
 await p.reload();await p.locator('.profile-edit').click();await p.locator('#name').fill('Legacy Updated');await p.locator('#save').click();await p.getByRole('heading',{name:'Legacy Updated'}).waitFor();assert.equal(saves[2].legacyIdentity.fullName,'Jane Updated');
 const records=await p.evaluate(async()=>{return (await import('./store.js')).listProfiles()});assert.equal(records[0].sourceDigest,'c'.repeat(64));assert.equal(records[0].serverSaved,true);
 console.log('PASS: edit icon placement, prefilled fields, cancel, failed-save recovery, same ID/PDF/work history, persisted edits, legacy source linkage.');
} finally {await c.close();await rm(temp,{recursive:true,force:true});}
