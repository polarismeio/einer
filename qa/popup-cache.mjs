const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-popup-cache-');
const ext=process.cwd()+'/dist';
const c=await chromium.launchPersistentContext(temp,{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
let releaseAuth,releaseGoogle;
try {
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const p=await c.newPage();p.setDefaultTimeout(10000);
 let authGate=null,googleGate=null,expired=false,offline=false,email='drive-before@example.test',connections=0;
 await p.route('https://e-astra.duckdns.org/**',async r=>{
  const path=new URL(r.request().url()).pathname;
  if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture-cache-session'}});
  if(path==='/api/auth/session') {
   if(authGate)await authGate;
   if(offline)return r.abort('failed');
   return r.fulfill({status:expired?401:200,json:expired?{}:{email:'winter@astra.ai'}});
  }
  if(path==='/openai/usage')return r.fulfill({json:{configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}}});
  if(path==='/health'||path==='/api/auth/logout')return r.fulfill({json:{ok:true}});
  if(path==='/google/connections') {
   connections++;if(googleGate)await googleGate;
   return r.fulfill({json:{configured:true,drive:{connected:true,email},gmail:{connected:false}}});
  }
  if(path==='/applications/search')return r.fulfill({json:{state:'ready',results:[]}});
  if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });
 await p.goto(new URL('popup.html',worker.url()).href);
 await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#settings-tab').click();
 await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent==='drive-before@example.test');
 await p.waitForFunction(async()=>{const {backendConnection}=await import('./backend.js');const {sessionStatus}=await import('./connection.js');return Boolean((await sessionStatus(await backendConnection()))?.google)});
 authGate=new Promise(resolve=>releaseAuth=resolve);googleGate=new Promise(resolve=>releaseGoogle=resolve);
 const start=Date.now();await p.reload();
 await p.waitForFunction(()=>!document.body.hasAttribute('data-starting')&&document.querySelector('#google-drive-status').textContent==='drive-before@example.test',{},{timeout:1500});
 assert(Date.now()-start<2000);assert(await p.locator('#account-features').evaluate(el=>el.inert));
 assert.equal(await p.locator('#settings-tab').getAttribute('aria-selected'),'true');
 email='drive-after@example.test';releaseAuth();authGate=null;
 await p.waitForFunction(()=>!document.querySelector('#account-features').inert);
 assert.equal(await p.locator('#google-drive-status').textContent(),'drive-before@example.test');
 releaseGoogle();googleGate=null;
 await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent==='drive-after@example.test');
 // Temporary network failure retains the cache but keeps mutations unavailable.
 offline=true;await p.reload();
 await p.waitForFunction(()=>document.querySelector('#notice').textContent.includes('Showing saved status'));
 assert.equal(await p.locator('#google-drive-status').textContent(),'drive-after@example.test');
 assert(await p.locator('#account-features').evaluate(el=>el.inert));
 offline=false;expired=true;await p.reload();await p.locator('#backend-form').waitFor();
 assert(await p.locator('#account-features').isHidden());
 assert.equal(await p.evaluate(async()=>{const {connection}=await import('./connection.js');return connection(undefined,'popup-status')}),undefined);
 // Signing out while validation is still pending must show login immediately.
 expired=false;
 await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
 await p.locator('#settings-tab').click();await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent==='drive-after@example.test');
 authGate=new Promise(resolve=>releaseAuth=resolve);await p.reload();
 await p.locator('#backend-disconnect').waitFor();await p.locator('#backend-disconnect').click();
 await p.locator('#backend-form').waitFor();releaseAuth();authGate=null;
 await p.waitForTimeout(150);
 assert(await p.locator('#account-features').isHidden());
 assert.equal(await p.evaluate(async()=>{const {connection}=await import('./connection.js');return connection(undefined,'popup-status')}),undefined);
 // A late cache write for an old session cannot cross into a replacement session.
 await p.evaluate(async()=>{
  const {connection,sessionStatus}=await import('./connection.js');
  const a={token:'old-session'},b={token:'new-session'};
  await connection(a,'astra-session');await sessionStatus(a,{identity:{email:'old@example.test'}});
  await connection(b,'astra-session');await sessionStatus(a,{google:{secret:'must-not-save'}});
  if(await sessionStatus(b)!==null)throw Error('Old session cache leaked');
  await connection(null,'astra-session');
 });
 console.log('PASS: cached status renders while auth is blocked, refresh updates it, offline retains read-only view, expiry clears it, and session replacement rejects stale writes.');
} finally {releaseAuth?.();releaseGoogle?.();await c.close();await rm(temp,{recursive:true,force:true})}
