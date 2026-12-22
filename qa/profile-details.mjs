const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-profile-details-'),ext=process.cwd()+'/dist';
await writeFile(temp+'/profile.pdf','%PDF-fixture');
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const p=await c.newPage();
 let saved,failRemove=true,removes=0;
 await p.route('https://e-astra.duckdns.org/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login')return route.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return route.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/health')return route.fulfill({json:{ok:true}});
  if(path==='/linkedin-pdfs/openai')return route.fulfill({json:{fullName:'Jane Doe',title:'Software Engineer',location:'Berlin',phone:'+49 555 0100',workHistory:[],education:[{institution:'Example University',degree:'BSc',fieldOfStudy:'Computer Science',gpa:'3.8/4.0',startDate:'2018',endDate:'2022',description:''}]}});
  if(path==='/applications/preferences')return route.fulfill({json:{}});
  if(path==='/profiles/save'){saved=route.request().postDataJSON();return route.fulfill({json:{ok:true}});}
  if(path==='/profiles/remove'){removes++;assert.equal(route.request().postDataJSON().id,saved.id);return route.fulfill(failRemove?{status:502,json:{detail:'Drive rename failed; retry.'}}:{json:{ok:true}});}
  if(path==='/google/connections')return route.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return route.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return route.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });
 await p.goto(new URL('popup.html',w.url()).href);await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#add').click();await p.locator('#linkedin-export').setInputFiles(temp+'/profile.pdf');
 await p.waitForFunction(()=>document.querySelector('#name').value==='Jane Doe');
 assert.equal(await p.locator('#phone-country').inputValue(),'DE');
 assert.equal(await p.locator('#phone').inputValue(),'5550100');
 await p.locator('#city').fill('Berlin');
 assert.equal(await p.locator('[data-education=gpa]').inputValue(),'3.8/4.0');
 await p.locator('[data-education=gpa]').fill('3.9/4.0');
 await p.locator('#add-education').click();
 const second=p.locator('.education-entry').nth(1);
 await second.locator('[data-education=institution]').fill('Second University');
 await second.locator('[data-education=degree]').fill('MSc');
 await second.locator('[data-education=fieldOfStudy]').fill('Robotics');
 await p.locator('#save').click();await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 assert.equal(saved.phoneCountryCode,'+49');assert.equal(saved.phone,'5550100');assert.equal(saved.city,'Berlin');
 assert.equal(saved.education.length,2);assert.equal(saved.education[0].gpa,'3.9/4.0');assert.equal(saved.education[1].fieldOfStudy,'Robotics');assert.match(saved.sourceDigest,/^[a-f0-9]{64}$/);
 await p.reload();await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 const text=await p.locator('.profile-card').textContent();for(const value of ['+49 5550100','Berlin','Example University','Computer Science','BSc','3.9/4.0','Second University','Robotics','MSc'])assert(text.includes(value));
 const disclosure=p.locator('.profile-disclosure');
 if(!await disclosure.evaluate(el=>el.open))await disclosure.locator('summary').click();
 const picker=p.locator('.profile-template input');
 await p.locator('.template-drop:enabled').waitFor();
 if(process.env.EINER_TEMPLATE_SCREENSHOT)await p.locator('.profile-template').screenshot({path:process.cwd()+'/docs/screenshots/profile-template.png'});
 await picker.setInputFiles(temp+'/profile.pdf');
 await p.locator('.template-drop strong',{hasText:'profile.pdf'}).waitFor();
 await p.reload();
 await p.waitForFunction(()=>document.querySelector('.template-drop strong')?.textContent==='profile.pdf');
 const templateCount=()=>p.evaluate(async()=>{
  const {profileDatabase}=await import('/profile-database.js');
  const db=await profileDatabase();
  const request=db.transaction('resumes').objectStore('resumes').count();
  return new Promise(resolve=>request.onsuccess=()=>resolve(request.result));
 });
 assert.equal(await templateCount(),1);
 if(process.env.EINER_UPDATE_SCREENSHOT)await p.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/profiles.png'});
 await p.locator('.profile-delete').click();await p.locator('.profile-delete').click();await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Drive rename failed'));
 assert.equal(await p.locator('.profile-card').count(),1);
 failRemove=false;if(await p.locator('.profile-delete').textContent()!=='Delete?')await p.locator('.profile-delete').click();await p.locator('.profile-delete').click();await p.waitForFunction(()=>document.querySelectorAll('.profile-card').length===0);assert.equal(removes,2);
 await p.reload();await p.locator('#empty').waitFor();
 assert.equal(await templateCount(),0);
 console.log('PASS: extracted/editable phone and multiple education entries; backend payload; persisted expanded card; failed removal retains card; retry removes local profile.');
} finally {await c.close();await rm(temp,{recursive:true,force:true});}
