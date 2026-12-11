const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-auto-open-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.host_permissions.push('https://*/*','http://*/*');await writeFile(ext+'/manifest.json',JSON.stringify(manifest));
// Observe requests without allowing the toolbar to steal focus during the navigation assertions.
await writeFile(ext+'/auto-open-worker.js',`globalThis.realOpenPopup=chrome.action.openPopup.bind(chrome.action);globalThis.autoOpenCalls=[];chrome.action.openPopup=async options=>{autoOpenCalls.push(options);};\n`+await readFile(ext+'/auto-open-worker.js','utf8'));
const c=await chromium.launchPersistentContext(temp+'/browser',{channel:'chromium',headless:true,args:['--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(15000);
try{
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 await c.route('https://*.example/**',r=>r.fulfill({contentType:'text/html',body:'<h1>Example</h1>'}));
 const page=await c.newPage();await page.goto('https://company.example/about');await page.bringToFront();await page.waitForTimeout(2000);
 assert.equal(await worker.evaluate(()=>autoOpenCalls.length),0);
 async function waitCalls(min){await worker.evaluate(min=>new Promise((resolve,reject)=>{const start=Date.now(),timer=setInterval(()=>{if(autoOpenCalls.length>=min){clearInterval(timer);resolve();}else if(Date.now()-start>10000){clearInterval(timer);reject(Error('No automatic open'));}},25)}),min);}
 await page.goto('https://company.example/careers');await waitCalls(1);
 const first=await worker.evaluate(()=>autoOpenCalls.length);await page.waitForTimeout(3200);assert.equal(await worker.evaluate(()=>autoOpenCalls.length),first,'Dismissed popup must not be repeatedly reopened');
 await page.evaluate(()=>history.pushState({},'','/jobs/123'));await waitCalls(first+1);
 const before=await worker.evaluate(()=>autoOpenCalls.length);
 const other=await c.newPage();await other.goto('https://company.example/about');await other.bringToFront();
 await page.evaluate(()=>history.pushState({},'','/jobs/456'));await other.waitForTimeout(2000);assert.equal(await worker.evaluate(()=>autoOpenCalls.length),before,'Background job must not steal focus');
 await page.bringToFront();await waitCalls(before+1);
 await page.goto('https://company.example/about');const structured=await worker.evaluate(()=>autoOpenCalls.length);
 await page.evaluate(()=>{const s=document.createElement('script');s.type='application/ld+json';s.textContent=JSON.stringify({'@type':'JobPosting',hiringOrganization:{name:'Acme'}});document.body.append(s);});await waitCalls(structured+1);
 const registered=await worker.evaluate(()=>chrome.scripting.getRegisteredContentScripts());assert(registered.some(s=>s.id==='einer-auto-open'));
 await worker.evaluate(()=>{chrome.action.openPopup=globalThis.realOpenPopup;});
 await page.goto('https://company.example/jobs/real-popup');await page.bringToFront();
 await worker.evaluate(()=>new Promise((resolve,reject)=>{const start=Date.now(),timer=setInterval(async()=>{const contexts=await chrome.runtime.getContexts({contextTypes:['POPUP']});if(contexts.length){clearInterval(timer);resolve();}else if(Date.now()-start>10000){clearInterval(timer);reject(Error('Real toolbar popup did not open'));}},100)}));
 console.log('PASS: actual automatic toolbar opening; career URL, SPA navigation, structured JobPosting, active-tab return, no ordinary-page opening or repeated reopening.');
}finally{await c.close();await rm(temp,{recursive:true,force:true});}
