const {chromium} = await import(process.env.EINER_PLAYWRIGHT_MODULE || 'playwright');
import {mkdtemp, writeFile, rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const ext=process.cwd()+'/dist';
const temporary = await mkdtemp('/tmp/einer-gate-');
const fixture = temporary + '/profile.pdf';
await writeFile(fixture, '%PDF-gate-test');
const c=await chromium.launchPersistentContext(temporary + '/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const w=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const p=await c.newPage();
 let valid=false,deny=false,hold=false,release;
 await p.route('https://e-astra.duckdns.org/**',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login'){valid=true;return route.fulfill({json:{email:'winter@astra.ai',access_token:'session'}});}
  if(!valid)return route.fulfill({status:401,json:{}});
  if(path==='/api/auth/session')return route.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/openai/usage')return route.fulfill({json:{configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}}});
  if(path==='/health')return route.fulfill({status:deny?403:200,json:{ok:true}});
  if(path==='/applications/preferences')return route.fulfill({json:{}});
  if(path==='/profiles/save')return route.fulfill({json:{ok:true}});
  if(path==='/api/auth/logout'){valid=false;return route.fulfill({json:{ok:true}});}
  if(path==='/linkedin-pdfs/openai'){
   if(hold)await new Promise(r=>release=r);
   return route.fulfill({json:{fullName:'Jane Doe',title:'Engineer',location:'Berlin',workHistory:[],education:[]}});
  }
  if(path==='/google/connections')return route.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return route.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return route.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });
 await p.goto(new URL('popup.html',w.url()).href);
 async function locked(){assert(await p.locator('#profile').isHidden());assert(await p.locator('nav').isHidden());assert(await p.locator('.attach-row').isHidden());assert(await p.locator('#pin').isEnabled());}
 await p.locator('#backend-form').waitFor();await p.waitForFunction(()=>!document.querySelector('#pin').disabled);await locked();
 const error=await p.evaluate(async()=>{try{await (await import('./store.js')).saveProfile('Engineer','Berlin','Unsigned');return null;}catch(e){return e.message;}});assert.match(error,/Sign in/);
 if (process.env.EINER_UPDATE_SCREENSHOT) await p.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/sign-in.png'});
 async function login(){await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();}
 await login();await p.locator('#profile-tab').click();await p.locator('#profile').waitFor();assert(await p.locator('nav').isVisible());
 await p.locator('#add').click();await p.locator('#linkedin-export').setInputFiles(fixture);await p.waitForFunction(()=>document.querySelector('#name').value==='Jane Doe');
 await p.locator('#save').click();await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 // Revocation during an open popup must block local mutation and hide saved data.
 valid=false;
 const denied=await p.evaluate(async()=>{try{await (await import('./store.js')).renameProfile('missing','Blocked');return false;}catch{return true;}});assert(denied);
 await p.locator('#backend-form').waitFor();await locked();assert.equal(await p.locator('#profiles').textContent(),'');
 await login();await p.locator('#profile-tab').click();await p.getByRole('heading',{name:'Jane Doe'}).waitFor();
 // An import that completes after sign-out cannot restore its fields or access.
 await p.locator('#add').click();hold=true;await p.locator('#linkedin-export').setInputFiles(fixture);while(!release)await new Promise(r=>setTimeout(r,20));
 await p.locator('#settings-tab').click();await p.locator('#backend-disconnect').click();await p.locator('#backend-form').waitFor();release();await locked();
 assert.equal(await p.locator('#name').inputValue(),'');
 // Valid Astra session without Einer permission cannot unlock the workspace.
 deny=true;await login();await p.waitForFunction(()=>document.querySelector('#backend-status').textContent.includes('does not have access'));await locked();
 console.log('PASS: signed-out gate, pin available, protected local storage, login unlock, authenticated import/save, revoked-session lock, late import ignored after sign-out, non-admin denied.');
} finally {await c.close(); await rm(temporary,{recursive:true,force:true});}
