const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-google-qa-');
const ext=process.cwd()+'/dist';
const contexts=[];
const ids=[];
try {
 for(let i=0;i<2;i++) {
  const c=await chromium.launchPersistentContext(temp+'/'+i,{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});contexts.push(c);
  const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
  const p=await c.newPage();
  let connected={drive:false,gmail:false};
  const calls=[];
  await c.route('https://accounts.google.com/**',r=>r.fulfill({contentType:'text/html',body:'Google consent fixture'}));
  await p.route('https://e-astra.duckdns.org/**',r=>{
   const req=r.request(),path=new URL(req.url()).pathname;
   if(!path.startsWith('/api/auth/')) {assert.match(req.headers()['x-einer-browser']||'',/^[a-f0-9]{64}$/);calls.push(req.headers()['x-einer-browser']);}
   if(path==='/api/auth/login')return r.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
   if(path==='/api/auth/session')return r.fulfill({json:{email:'winter@astra.ai'}});
   if(path==='/openai/usage')return r.fulfill({json:{configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}}});
  if(path==='/api/auth/logout'||path==='/health')return r.fulfill({json:{ok:true}});
   if(path==='/google/connections')return r.fulfill({json:{configured:true,...Object.fromEntries(['drive','gmail'].map(service=>[service,{connected:connected[service],pending:false,email:service+i+'@example.test'}]))}});
   if(path==='/google/connect'){connected[req.postDataJSON().service]=true;return r.fulfill({json:{url:'https://accounts.google.com/o/oauth2/v2/auth?state=fixture'}})}
   if(path==='/google/disconnect'){connected[req.postDataJSON().service]=false;return r.fulfill({json:{ok:true}})}
   if(path==='/applications/search')return r.fulfill({json:{state:'ready',results:[]}});
   if(path==='/jobs/status')return r.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return r.fulfill({json:{connected:false,file:null}});
  throw Error(path);
  });
  await p.goto(new URL('popup.html',worker.url()).href);
  assert(await p.locator('#account-features').isHidden());
  await p.locator('#login-email').fill('winter@astra.ai');await p.locator('#login-password').fill('fixture');await p.locator('#backend-form button').click();
  await p.locator('#settings-tab').click();
  await p.locator('#usage-totals').waitFor();
  assert.equal(await p.locator('#usage-today').textContent(),'$0.0024');
  assert.equal(await p.locator('#usage-month').textContent(),'$0.12');
  assert.match(await p.locator('#usage-count').textContent(),/21,000 tokens/);
  await p.locator('#usage-refresh').click();
  await p.locator('#usage-refresh:enabled').waitFor();
  if(i===0)await p.locator('#usage-card').screenshot({path:'docs/screenshots/openai-usage.png'});
  await p.locator('#google-drive-connect').waitFor();
  await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent==='Not connected');
  await p.locator('#google-drive-connect').click();
  await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent.includes('@example.test'));
  await p.locator('#google-gmail-connect').click();
  await p.waitForFunction(()=>document.querySelector('#google-gmail-status').textContent.includes('@example.test'));
  await p.reload();await p.locator('#settings-tab').click();
  await p.waitForFunction(()=>document.querySelector('#google-gmail-status').textContent.includes('@example.test'));
  const browserIds=await p.evaluate(async()=>{const {browserIdentity}=await import('./connection.js');return Promise.all(Array.from({length:10},()=>browserIdentity()))});
  assert.equal(new Set(browserIds).size,1);assert.equal(new Set(calls).size,1);ids.push(browserIds[0]);
  if(i===0) {await p.evaluate(()=>{const section=document.querySelector('#settings');section.scrollTop=document.querySelector('#account-features').getBoundingClientRect().top-section.getBoundingClientRect().top+section.scrollTop});await p.locator('body').screenshot({path:'docs/screenshots/settings.png'});}
  await p.locator('#google-drive-disconnect').click();
  await p.waitForFunction(()=>document.querySelector('#google-drive-status').textContent==='Not connected');
  assert.match(await p.locator('#google-gmail-status').textContent(),/@example.test/);
  await p.locator('#backend-disconnect').click();await p.locator('#backend-form').waitFor();
  assert(await p.locator('#account-features').isHidden());
 }
 assert.notEqual(ids[0],ids[1]);
 console.log('PASS: two Chrome profiles get distinct persistent IDs; settings connect/reconnect/disconnect and auth gates work.');
} finally {for(const c of contexts)await c.close();await rm(temp,{recursive:true,force:true})}
