const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-history-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://acme.test/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
// A popup opened as a test tab must target the job tab, as the real action popup does.
await writeFile(ext+'/popup.js',`const originalQuery=chrome.tabs.query.bind(chrome.tabs);chrome.tabs.query=async q=>q.active&&q.currentWindow?originalQuery({url:'https://acme.test/*'}):originalQuery(q);\n`+await readFile(ext+'/popup.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
const fixture={state:'ready',company:'Acme',since:'2026-09-11',dateBasis:'Date added in Notion',results:[{position:'Platform Engineer',profile:'James — Backend',date:'2026-12-01',notionUrl:'https://notion.so/example'},{position:'Product Engineer',profile:'James — Full Stack',date:'2026-11-15',notionUrl:'https://notion.so/another'}]};
try {
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker'),id=new URL(worker.url()).host;
 await worker.evaluate(()=>{chrome.action.openPopup=async()=>{};});
 await worker.evaluate(data=>{globalThis.historyFixture=data;globalThis.historyCalls=[];const original=fetch;globalThis.fetch=async(url,options)=>{
  if(String(url).endsWith('/applications/search')){historyCalls.push(JSON.parse(options.body));if(globalThis.delayHistory)await new Promise(r=>globalThis.releaseHistory=r);return new Response(JSON.stringify(historyFixture),{headers:{'Content-Type':'application/json'}})}
  if(String(url).endsWith('/jobs'))return new Response(JSON.stringify({message:'Saved fixture'}),{headers:{'Content-Type':'application/json'}});
  return original(url,options);
 };},fixture);
 await c.route('https://acme.test/**',route=>route.fulfill({contentType:'text/html',body:'<title>Acme role</title><h1>Engineer</h1><script type="application/ld+json">{"@type":"JobPosting","hiringOrganization":{"name":"Acme","sameAs":"https://acme.test"}}</script>'}));
 const job=await c.newPage();await job.goto('https://acme.test/jobs/one');
 const admin=await c.newPage();await admin.goto('chrome://extensions');
 for(const host of ['https://*/*','http://*/*'])await admin.evaluate(async({id,host})=>chrome.developerPrivate.addHostPermission(id,host),{id,host});
 await admin.close();
 // Open shadow roots only in this test, for assertions against the rendered panel.
 await worker.evaluate(async()=>{const [tab]=await chrome.tabs.query({url:'https://acme.test/*'});await chrome.scripting.executeScript({target:{tabId:tab.id},func:()=>{const attach=Element.prototype.attachShadow;Element.prototype.attachShadow=function(o){return attach.call(this,{...o,mode:'open'})}}})});
 let result=fixture,fail=false;const calls=[];
 const popup=async()=>{const p=await c.newPage();await p.route('https://e-astra.duckdns.org/**',route=>{
  const path=new URL(route.request().url()).pathname;
  if(path==='/api/auth/login')return route.fulfill({json:{email:'winter@astra.ai',access_token:'fixture'}});
  if(path==='/api/auth/session')return route.fulfill({json:{email:'winter@astra.ai'}});
  if(path==='/openai/usage')return route.fulfill({json:{configured:true,model:'gpt-6-luna',firstUsage:'2026-12-10',today:{estimatedUsd:0.0024},month:{estimatedUsd:0.12,requests:12,inputTokens:20000,outputTokens:1000}}});
  if(path==='/api/auth/logout'||path==='/health')return route.fulfill({json:{ok:true}});
  if(path==='/applications/search'){calls.push(route.request().postDataJSON());return route.fulfill(fail?{status:503,json:{detail:'Notion unavailable; retry.'}}:{json:result});}
  if(path==='/google/connections')return route.fulfill({json:{configured:true,drive:{connected:false},gmail:{connected:false}}});
  if(path==='/jobs/status')return route.fulfill({json:{saved:false}});
  if(path==='/drive/resume')return route.fulfill({json:{connected:false,file:null}});
  throw Error(path);
 });await p.goto('chrome-extension://'+id+'/popup.html');return p;};
 let ui=await popup();await ui.locator('#login-email').fill('winter@astra.ai');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.locator('#application-results .application-card').nth(1).waitFor();assert(await ui.locator('#application').isVisible());
 assert.match(await ui.locator('#application-results').textContent(),/James — Backend/);
 assert.equal(calls.at(-1).company,'Acme');
 await ui.locator('#application-tab').focus();await ui.keyboard.press('ArrowRight');assert(await ui.locator('#profile').isVisible());await ui.keyboard.press('Home');assert(await ui.locator('#application').isVisible());
 await ui.locator('#refresh-applications:enabled').click();await ui.locator('#refresh-applications:enabled').waitFor();assert.equal(calls.at(-1).refresh,true);
 fail=true;await ui.locator('#refresh-applications').click();await ui.waitForFunction(()=>document.querySelector('#history-error').textContent.includes('Notion unavailable'));assert.equal(await ui.locator('.application-card').count(),0);
 fail=false;await ui.locator('#application-tab').click();await ui.locator('.application-card').nth(1).waitFor();
 await ui.locator('body').screenshot({path:process.cwd()+'/docs/screenshots/applications.png'});
 await ui.locator('#pin:enabled').check();const host=job.locator('#einer-page-launcher-'+id);await host.waitFor({state:'attached'});assert(await host.isHidden());
 await ui.close();await job.bringToFront();await host.waitFor({state:'visible'});await job.locator('.history').waitFor();
 assert.match(await job.locator('.history').textContent(),/James — Full Stack/);await job.waitForFunction(()=>document.querySelector('[id^=einer-page-launcher]').shadowRoot.querySelector('.launch').getBoundingClientRect().width>=299);
 await job.screenshot({path:process.cwd()+'/docs/screenshots/application-launcher.png'});
 // Changing company clears stale results and collapses the launcher.
 await worker.evaluate(()=>{historyFixture={state:'ready',company:'Other',since:'2026-09-11',results:[]}});
 await job.evaluate(()=>{history.pushState({},'','/jobs/two');document.querySelector('script').textContent=JSON.stringify({'@type':'JobPosting',hiringOrganization:{name:'Other'}})});
 await job.locator('.history').waitFor({state:'hidden'});await job.waitForFunction(()=>document.querySelector('[id^=einer-page-launcher]').shadowRoot.querySelector('.launch').getBoundingClientRect().width<45);
 // A pending response from the prior company must not reappear after navigation.
 await worker.evaluate(data=>{historyFixture=data;delayHistory=true},fixture);
 await job.evaluate(()=>history.pushState({},'','/jobs/three'));
 await new Promise(r=>setTimeout(r,2500));assert(await worker.evaluate(()=>Boolean(globalThis.releaseHistory)));
 await job.evaluate(()=>history.pushState({},'','/jobs/four'));
 await worker.evaluate(()=>{delayHistory=false;historyFixture={state:'ready',company:'Other',since:'2026-09-11',results:[]};releaseHistory()});
 await new Promise(r=>setTimeout(r,2500));assert(await job.locator('.history').isHidden());
 // Sign-out clears existing private history immediately and suppresses future fetches.
 await worker.evaluate(data=>historyFixture=data,fixture);await job.evaluate(()=>history.pushState({},'','/jobs/five'));await job.locator('.history').waitFor();
 ui=await popup();await host.waitFor({state:'hidden'});await ui.locator('#settings-tab').click();await ui.locator('#backend-disconnect').click();await ui.locator('#login-email').waitFor();await ui.close();await job.bringToFront();await job.locator('.history').waitFor({state:'hidden'});
 const count=await worker.evaluate(()=>historyCalls.length);await job.evaluate(()=>history.pushState({},'','/jobs/six'));await new Promise(r=>setTimeout(r,2500));assert.equal(await worker.evaluate(()=>historyCalls.length),count);
 console.log('PASS: Application tab, profile attribution, keyboard navigation, explicit refresh, errors, automatic launcher expansion, company navigation, stale responses, popup hiding and sign-out privacy.');
} finally {await c.close();await rm(temp,{recursive:true,force:true});}
