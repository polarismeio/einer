const {chromium} = await import(process.env.EINER_PLAYWRIGHT_MODULE || 'playwright');
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
const temporary=await mkdtemp('/tmp/einer-popup-launcher-');
const ext=process.cwd()+'/dist';
const c=await chromium.launchPersistentContext(temporary,{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
try {
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');const id=new URL(worker.url()).host;
 await worker.evaluate(()=>{chrome.action.openPopup=async()=>{};});
 await c.route('https://*.test/**',route=>route.fulfill({body:'<h1>Job</h1>',contentType:'text/html'}));
 const job=await c.newPage();await job.goto('https://jobs.test/role');
 const admin=await c.newPage();await admin.goto('chrome://extensions');
 for(const host of ['https://*/*','http://*/*'])await admin.evaluate(async({id,host})=>chrome.developerPrivate.addHostPermission(id,host),{id,host});
 const popupURL='chrome-extension://'+id+'/popup.html';
 const ui=await c.newPage();await ui.goto(popupURL);await ui.locator('#pin:enabled').check();
 const selector='#einer-page-launcher-'+id;
 await job.locator(selector).waitFor({state:'attached'});assert(await job.locator(selector).isHidden());
 await ui.close();await job.locator(selector).waitFor({state:'visible'});
 const first=await c.newPage();await first.goto(popupURL);await job.locator(selector).waitFor({state:'hidden'});
 const second=await c.newPage();await second.goto(popupURL);await second.locator('#pin:enabled').waitFor();
 await first.close();assert(await job.locator(selector).isHidden());
 await job.goto('https://jobs.test/another');await job.locator(selector).waitFor({state:'attached'});assert(await job.locator(selector).isHidden());
 await second.close();await job.locator(selector).waitFor({state:'visible'});
 const last=await c.newPage();await last.goto(popupURL);await last.locator('#pin:enabled').uncheck();
 await job.locator(selector).waitFor({state:'detached'});await last.close();
 await job.reload();assert.equal(await job.locator(selector).count(),0);
 console.log('PASS: pin while popup open stays hidden; closing restores; multiple popups; navigation while hidden; unpin prevents restoration.');
} finally {await c.close();await rm(temporary,{recursive:true,force:true});}
