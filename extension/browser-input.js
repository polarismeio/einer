// Narrow browser input transport. Only the authenticated popup starts a session;
// only its exact top-level Greenhouse document can issue input operations.
import {requireAccess} from './backend.js';
const sessions=new Map();
let authEpoch=0,watchingDetach=false;
function watchDetach(){
 if(watchingDetach||!chrome.debugger?.onDetach)return;
 chrome.debugger.onDetach.addListener(({tabId})=>{const session=sessions.get(tabId);if(session){clearTimeout(session.timer);sessions.delete(tabId);}});
 watchingDetach=true;
}
const allowed=new Set(['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io']);
const isPopup=sender=>sender.url===chrome.runtime.getURL('popup.html');
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
let clipboardTask=Promise.resolve();
async function copyLinkedIn(text,check) {
 const url=new URL(text);
 if(!['https:','http:'].includes(url.protocol)||!(url.hostname==='linkedin.com'||url.hostname.endsWith('.linkedin.com'))||text.length>2048)throw Error('Invalid LinkedIn URL.');
 const task=clipboardTask.then(async()=>{
  const contexts=await chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT'],documentUrls:[chrome.runtime.getURL('clipboard.html')]});
  if(!contexts.length)await chrome.offscreen.createDocument({url:'clipboard.html',reasons:['CLIPBOARD'],justification:'Copy the saved LinkedIn profile URL for pasting into the application.'});
  try {
   await check();
   const result=await chrome.runtime.sendMessage({type:'einer-copy-linkedin',text});
   if(!result?.ok)throw Error(result?.error||'Could not copy the LinkedIn URL.');
  }finally{await chrome.offscreen.closeDocument();}
 });
 clipboardTask=task.catch(()=>{});return task;
}
async function stop(tabId) {
 const session=sessions.get(tabId);if(!session)return;
 sessions.delete(tabId);clearTimeout(session.timer);
 if(session.key)await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',...session.key}).catch(()=>{});
 if(session.mouse)await chrome.debugger.sendCommand({tabId},'Input.dispatchMouseEvent',{type:'mouseReleased',...session.mouse}).catch(()=>{});
 await chrome.debugger.detach({tabId}).catch(()=>{});
}
export function stopBrowserInputs(){for(const tabId of sessions.keys())void stop(tabId);}
async function start(message,sender) {
 if(!isPopup(sender))throw Error('Open Einer to start browser input.');
 const epoch=authEpoch;
 await requireAccess();
 const tab=await chrome.tabs.get(message.tabId),url=new URL(tab.url);
 if(!tab.active||url.protocol!=='https:'||!allowed.has(url.hostname))throw Error('Open the application directly on Greenhouse for browser input.');
 const [document]=await chrome.scripting.executeScript({target:{tabId:tab.id,frameIds:[0]},func:()=>location.href});
 if(document.documentId!==message.documentId||document.result!==message.url)throw Error('The application changed. Scan again.');
 if(sessions.has(tab.id))throw Error('Browser input is already running.');
 watchDetach();
 await chrome.debugger.attach({tabId:tab.id},'1.3');
 if(epoch!==authEpoch){await chrome.debugger.detach({tabId:tab.id}).catch(()=>{});throw Error('Your session changed.');}
 const session={token:crypto.randomUUID(),url:tab.url,documentId:document.documentId,busy:false,x:0,y:0};
 sessions.set(tab.id,session);session.timer=setTimeout(()=>void stop(tab.id),180000);
 return {token:session.token};
}
async function input(message,sender) {
 const tabId=sender.tab?.id,session=sessions.get(tabId);
 if(!session||sender.frameId!==0||sender.documentId!==session.documentId||sender.url!==session.url||message.token!==session.token)throw Error('Browser input session ended.');
 if(session.busy)throw Error('An input operation is already running.');
 session.busy=true;
 const check=async()=>{
  const tab=await chrome.tabs.get(tabId);
  if(sessions.get(tabId)!==session||!tab.active||tab.url!==session.url)throw Error('The active application changed.');
 };
 const send=async(method,params)=>{
  await check();
  return chrome.debugger.sendCommand({tabId},method,params);
 };
 try {
  const {action}=message;
  if(['move','click','wheel'].includes(action)) {
   const {x,y}=message;
   if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>20000||y>20000)throw Error('Invalid input position.');
   const dx=x-session.x,dy=y-session.y,steps=Math.max(2,Math.min(24,Math.ceil(Math.hypot(dx,dy)/35)));
   for(let i=1;i<=steps;i++) {
    const t=i/steps,u=t*t*(3-2*t);
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:session.x+dx*u,y:session.y+dy*u});await delay(8);
   }
   session.x=x;session.y=y;
   if(action==='wheel') {
    if(!Number.isFinite(message.deltaY)||Math.abs(message.deltaY)>480)throw Error('Invalid scroll step.');
    await send('Input.dispatchMouseEvent',{type:'mouseWheel',x,y,deltaX:0,deltaY:message.deltaY});await delay(90);
   }
   if(action==='click') {
    session.mouse={x,y,button:'left',clickCount:1};
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...session.mouse});
    try {await delay(60);} finally {await send('Input.dispatchMouseEvent',{type:'mouseReleased',x,y,button:'left',clickCount:1});session.mouse=null;}
   }
  } else if(action==='key') {
   const key=message.key;
   const keys={Tab:9,Backspace:8,ArrowDown:40,ArrowUp:38,Home:36};
   if(!(key in keys)&&key!=='SelectAll')throw Error('Unsupported input key.');
   const params=key==='SelectAll'?{key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2}:{key,code:key,windowsVirtualKeyCode:keys[key]};
   session.key=params;
   await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...params});
   try{await delay(35);}finally{await send('Input.dispatchKeyEvent',{type:'keyUp',...params});session.key=null;}
  } else if(action==='pasteLinkedIn') {
   if(typeof message.text!=='string')throw Error('Invalid LinkedIn URL.');
   await check();await copyLinkedIn(message.text,check);
   const params={key:'v',code:'KeyV',windowsVirtualKeyCode:86,modifiers:2};
   session.key=params;
   await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...params});
   try{await delay(50);}finally{await send('Input.dispatchKeyEvent',{type:'keyUp',...params});session.key=null;}
  } else if(action==='character') {
   if(typeof message.text!=='string'||[...message.text].length!==1||/[\x00-\x1f\x7f]/.test(message.text))throw Error('Invalid character.');
   const key=message.text;
   session.key={key};
   await send('Input.dispatchKeyEvent',{type:'keyDown',key,text:key,unmodifiedText:key});
   try{await delay(40);}finally{await send('Input.dispatchKeyEvent',{type:'keyUp',key});session.key=null;}
  } else throw Error('Unsupported browser input action.');
  return {};
 } finally {session.busy=false;}
}
async function run(message,sender) {
 const {token}=await start(message,sender);
 const record=state=>chrome.storage.session.set({['input-result:'+message.tabId]:{documentId:message.documentId,...state}});
 try {
  await record({status:'running',message:'Filling…'});
  const [result]=await chrome.scripting.executeScript({target:{tabId:message.tabId,documentIds:[message.documentId]},
   func:request=>globalThis.einerGreenhouse?.run(request),args:[{...message.request,inputToken:token}]});
  if(!result?.result)throw Error('The form changed. Scan again.');
  await record({status:'complete',message:''});
  return {result:result.result};
 } catch(error){await record({status:'error',message:error.message||'Browser input stopped. Review the page.'});throw error;}
 finally {await stop(message.tabId);}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type==='astra-session-changed'&&isPopup(sender)){authEpoch++;stopBrowserInputs();}
 if(message?.type==='einer-input-status'&&isPopup(sender)){reply({ok:true,running:sessions.has(message.tabId)});return;}
 if(!['einer-input-start','einer-input-run','einer-input','einer-input-stop'].includes(message?.type))return;
 const end=async()=>{
  const tabId=isPopup(sender)?message.tabId:sender.tab?.id,session=sessions.get(tabId);
  if(!session||session.token!==message.token||(!isPopup(sender)&&(sender.frameId!==0||session.documentId!==sender.documentId)))throw Error('Invalid input session.');
  await stop(tabId);
 };
 const operation=message.type==='einer-input-run'?run(message,sender):message.type==='einer-input-start'?start(message,sender):message.type==='einer-input'?input(message,sender):end();
 operation.then(result=>reply({ok:true,...result}),error=>reply({ok:false,error:error.message}));return true;
});
watchDetach();
chrome.tabs.onRemoved.addListener(tabId=>void stop(tabId));
chrome.tabs.onUpdated.addListener((tabId,change)=>{if(change.status==='loading'||change.url)void stop(tabId);});
chrome.tabs.onActivated.addListener(({tabId})=>{for(const id of sessions.keys())if(id!==tabId)void stop(id);});
