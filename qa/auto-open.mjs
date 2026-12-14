// Verify the shipped toolbar configuration and the native side panel.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-toolbar-'),ext=process.cwd()+'/dist';
const c=await chromium.launchPersistentContext(temp,{channel:'chromium',headless:!process.env.EINER_HEADED,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});
c.setDefaultTimeout(12000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const id=new URL(worker.url()).host;
 const admin=await c.newPage();await admin.goto('chrome://extensions');
 for(const host of ['https://*/*','http://*/*'])await admin.evaluate(({id,host})=>chrome.developerPrivate.addHostPermission(id,host),{id,host});
 await c.route('https://company.example/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Job</h1>'}));
 const page=await c.newPage();await page.goto('https://company.example/careers');
 assert.equal(await worker.evaluate(()=>chrome.action.getPopup({})),'');
 assert.equal(await worker.evaluate(async()=>(await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick),true);
 assert.equal(await worker.evaluate(async()=>(await chrome.scripting.getRegisteredContentScripts()).some(s=>s.id==='einer-auto-open')),false);
 const ui=await c.newPage();
 await ui.goto('chrome-extension://'+id+'/popup.html');
 await ui.locator('#pin:enabled').check();
 const launcher=page.locator('#einer-page-launcher-'+id);
 await launcher.waitFor({state:'attached'});
 await page.bringToFront();
 await launcher.waitFor({state:'visible'});
 const windowId=await ui.evaluate(async()=>(await chrome.windows.getCurrent()).id);
 await ui.evaluate(windowId=>chrome.sidePanel.open({windowId}),windowId);
 await launcher.waitFor({state:'hidden'});
 assert.equal(await worker.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']})).length),1);
 await page.reload();
 await launcher.waitFor({state:'attached'});
 await page.waitForTimeout(600);
 assert(await launcher.isHidden());
 assert.equal(await worker.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['POPUP']})).length),0);
 await ui.evaluate(windowId=>chrome.sidePanel.close({windowId}),windowId);
 await launcher.waitFor({state:'visible'});
 console.log('PASS: panel-only toolbar, pinned launcher hidden through reload and restored on close.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
