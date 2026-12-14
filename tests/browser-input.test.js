import {InputRhythm,keyDescriptor} from '../extension/input-rhythm.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
test('browser input is authenticated, document-bound, scoped to active Greenhouse and detached on logout',async()=>{
 let listener,auth=true,attached=0,detached=0,failShiftUp=false;
 const events=()=>({addListener(){}});
 const tab={id:1,active:true,url:'https://job-boards.greenhouse.io/example/jobs/1'};
 const commands=[];
 const chrome={runtime:{getURL:path=>'chrome-extension://test/'+path,onMessage:{addListener(fn){listener=fn}}},
 tabs:{get:async()=>tab,onRemoved:events(),onUpdated:events(),onActivated:events()},
 scripting:{executeScript:async()=>[{documentId:'doc',result:tab.url}]},
 debugger:{attach:async()=>attached++,detach:async()=>detached++,sendCommand:async(_,method,params)=>{commands.push({method,params});if(failShiftUp&&params.type==='keyUp'&&params.key==='Shift'){failShiftUp=false;throw Error('Fixture release failure')}},onDetach:events()}};
 const source=(await readFile('extension/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';",'const requireAccess=checkAuth;').replace("import {InputRhythm,keyDescriptor} from './input-rhythm.js';",'').replace('export function','function').replace(/^export \{.*\};$/gm,'');
 vm.runInNewContext(source,{InputRhythm,keyDescriptor,performance,chrome,URL,crypto:webcrypto,setTimeout,clearTimeout,checkAuth:async()=>{if(!auth)throw Error('Unauthorized')}});
 const popup={url:'chrome-extension://test/popup.html'};
 const page={url:tab.url,tab:{id:1},frameId:0,documentId:'doc'};
 const call=(message,sender=popup)=>new Promise(resolve=>listener(message,sender,resolve));
 const start={type:'einer-input-start',tabId:1,documentId:'doc',url:tab.url};
 assert.equal((await call(start,page)).ok,false);
 auth=false;assert.equal((await call(start)).ok,false);assert.equal(attached,0);auth=true;
 tab.url='https://example.com/';assert.equal((await call(start)).ok,false);tab.url=start.url;
 const session=await call(start);assert(session.ok);assert.equal(attached,1);
 const command={type:'einer-input',token:session.token,action:'character',text:'A'};
 assert.equal((await call(command,{...page,documentId:'other'})).ok,false);
 assert.equal((await call({...command,action:'Runtime.evaluate'},page)).ok,false);
 assert.equal((await call({...command,action:'wheel',x:NaN,y:20,deltaY:200},page)).ok,false);
 assert.equal((await call({...command,action:'pasteLinkedIn',text:'https://example.com/in/profile'},page)).ok,false);
 assert.equal(commands.length,0);
 assert((await call(command,page)).ok);assert.equal(commands[0].method,'Input.dispatchKeyEvent');
 assert.equal(commands.at(-1).params.type,'keyUp');assert.equal(commands.at(-1).params.key,'Shift');assert(commands.some(c=>c.params.key==='A'&&c.params.code==='KeyA'&&c.params.modifiers===8));
 assert((await call({...command,action:'key',key:'SelectAll'},page)).ok);assert.equal(commands.at(-1).params.key,'Control');assert.equal(commands.at(-1).params.type,'keyUp');
 tab.active=false;assert.equal((await call(command,page)).ok,false);tab.active=true;
 failShiftUp=true;assert.equal((await call(command,page)).ok,false);
 listener({type:'astra-session-changed'},popup,()=>{});await new Promise(resolve=>setTimeout(resolve,0));
 assert.equal(detached,1);assert.equal((await call(command,page)).ok,false);
});

test('background loads if debugger API is unavailable',async()=>{
 const event={addListener(){}};
 const chrome={runtime:{onMessage:event},tabs:{onRemoved:event,onUpdated:event,onActivated:event}};
 const source=(await readFile('extension/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';",'const requireAccess=async()=>{};').replace("import {InputRhythm,keyDescriptor} from './input-rhythm.js';",'').replace('export function','function').replace(/^export \{.*\};$/gm,'');
 assert.doesNotThrow(()=>vm.runInNewContext(source,{InputRhythm,keyDescriptor,chrome,setTimeout,clearTimeout}));
});

test('shipped manifest declares debugger as required and autofill never requests it optionally',async()=>{
 const manifest=JSON.parse(await readFile('extension/manifest.json','utf8'));
 assert(manifest.permissions.includes('debugger'));
 assert(!manifest.optional_permissions?.includes('debugger'));
 const code=await readFile('extension/autofill.js','utf8');
 assert(!/permissions\.request\(\{permissions:\['debugger'\]/.test(code));
});

test('a Workday session allows Enter and pasted text, survives a route change and reports Cancel',async()=>{
 let listener,detach;
 const events=()=>({addListener(){}}),commands=[];
 const tab={id:2,active:true,url:'https://example.wd3.myworkdayjobs.com/en-US/site/job/role/apply/applyManually'};
 const chrome={runtime:{getURL:path=>'chrome-extension://test/'+path,onMessage:{addListener(fn){listener=fn}}},
 tabs:{get:async()=>tab,onRemoved:events(),onUpdated:events(),onActivated:events()},
 scripting:{executeScript:async()=>[{documentId:'doc',result:tab.url}]},
 debugger:{attach:async()=>{},detach:async()=>{},sendCommand:async(_,method,params)=>commands.push({method,params}),onDetach:{addListener(fn){detach=fn}}}};
 const source=(await readFile('extension/browser-input.js','utf8')).replace("import {requireAccess} from './backend.js';",'const requireAccess=async()=>{};').replace("import {InputRhythm,keyDescriptor} from './input-rhythm.js';",'').replace('export function','function').replace(/^export \{.*\};$/gm,'')+';globalThis.api={startWorkday,cancelled};';
 const context={InputRhythm,keyDescriptor,performance,chrome,URL,crypto:webcrypto,setTimeout,clearTimeout};
 vm.runInNewContext(source,context);
 const {token}=await context.api.startWorkday(2);
 // The content script still reports the URL the document was first loaded with.
 const page={url:'https://example.wd3.myworkdayjobs.com/en-US/site/login',tab:{id:2},frameId:0,documentId:'doc'};
 const call=message=>new Promise(resolve=>listener({type:'einer-input',token,...message},page,resolve));
 assert((await call({action:'key',key:'Enter'})).ok);
 assert.equal(commands[0].params.text,'\r');
 assert((await call({action:'insert',text:'Built APIs.\nRan them.'})).ok);
 assert.equal(commands.at(-1).method,'Input.insertText');
 detach({tabId:2},'canceled_by_user');
 assert(context.api.cancelled.has(2));
 assert.equal((await call({action:'key',key:'Enter'})).ok,false);
 tab.url='https://example.com/';
 await assert.rejects(()=>context.api.startWorkday(2));
});
