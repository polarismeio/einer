// Narrow browser input transport. A session starts from the authenticated popup
// (Greenhouse) or from its Workday run; only that exact top-level document can
// issue input operations.
import {requireAccess} from './backend.js';
import {InputRhythm,keyDescriptor} from './input-rhythm.js';
const sessions=new Map(),cancelled=new Set();
let authEpoch=0,watchingDetach=false;
function watchDetach(){
 if(watchingDetach||!chrome.debugger?.onDetach)return;
 chrome.debugger.onDetach.addListener(({tabId},reason)=>{
  const session=sessions.get(tabId);if(!session)return;
  clearTimeout(session.timer);sessions.delete(tabId);
  // Cancel on Chrome's debugging bar stops the whole Workday run.
  if(session.workday&&reason==='canceled_by_user')cancelled.add(tabId);
 });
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
 for(const params of session.held?.values()||[])await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',...params,modifiers:0}).catch(()=>{});
 if(session.shift)await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,modifiers:0}).catch(()=>{});
 if(session.control)await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',key:'Control',code:'ControlLeft',windowsVirtualKeyCode:17,modifiers:0}).catch(()=>{});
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
 return open(tab,document.documentId,epoch);
}
async function open(tab,documentId,epoch,workday=false) {
 if(sessions.has(tab.id))throw Error('Browser input is already running.');
 watchDetach();
 await chrome.debugger.attach({tabId:tab.id},'1.3');
 if(epoch!==authEpoch){await chrome.debugger.detach({tabId:tab.id}).catch(()=>{});throw Error('Your session changed.');}
 const session={windowId:tab.windowId,token:crypto.randomUUID(),url:tab.url,documentId,workday,busy:false,x:0,y:0,rhythm:new InputRhythm(),mode:null,lastKeyAt:0,lastKeyUp:0,held:new Map(),placed:false,step:[0,1]};
 sessions.set(tab.id,session);session.timer=setTimeout(()=>void stop(tab.id),180000);
 return {token:session.token};
}
// Keep one session for the current Workday document; navigation ends the old one.
async function startWorkday(tabId) {
 const epoch=authEpoch;
 const tab=await chrome.tabs.get(tabId),url=new URL(tab.url);
 if(!tab.active||url.protocol!=='https:'||!url.hostname.endsWith('.myworkdayjobs.com'))throw Error('Keep the Workday tab open for browser input.');
 const [document]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>location.href});
 if(document.result!==tab.url)throw Error('The application changed.');
 const session=sessions.get(tabId);
 if(session?.documentId===document.documentId&&session.url===tab.url)return {token:session.token};
 await stop(tabId);
 await requireAccess();
 return open(tab,document.documentId,epoch,true);
}
async function input(message,sender) {
 const tabId=sender.tab?.id,session=sessions.get(tabId);
 // After an in-page route change Chrome still reports the document's first URL,
 // so Workday relies on the document ID and the tab URL checked before each command.
 if(!session||sender.frameId!==0||sender.documentId!==session.documentId||!session.workday&&sender.url!==session.url||message.token!==session.token)throw Error('Browser input session ended.');
 if(session.busy)throw Error('An input operation is already running.');
 session.busy=true;
 // A long Workday step stays attached while it is still typing.
 if(session.workday){clearTimeout(session.timer);session.timer=setTimeout(()=>void stop(tabId),180000);}
 const check=async()=>{
  const tab=await chrome.tabs.get(tabId);
  if(sessions.get(tabId)!==session||!tab.active||tab.url!==session.url)throw Error('The active application changed.');
 };
 const send=async(method,params)=>{
  await check();
  return chrome.debugger.sendCommand({tabId},method,params);
 };
 const controlChord=async params=>{
  try {
   session.control=true;
   await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Control',code:'ControlLeft',windowsVirtualKeyCode:17,modifiers:2});
   await delay(session.rhythm.delay(25));session.key=params;
   await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...params});
   await delay(session.rhythm.lognormal(65,0.3,30,150));
  }finally{
   if(sessions.get(tabId)===session){
    if(session.key)await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',...session.key});
    session.key=null;
    await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',key:'Control',code:'ControlLeft',windowsVirtualKeyCode:17,modifiers:0});
    session.control=false;
   }
  }
 };
 try {
  const {action}=message;
  if(['move','click','wheel'].includes(action)) {
   const {x,y}=message;
   if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||y<0||x>20000||y>20000)throw Error('Invalid input position.');
   const width=Number.isFinite(message.width)?Math.max(2,Math.min(message.width,20000)):30;
   const bounds=message.viewport&&Number.isFinite(message.viewport.width)&&Number.isFinite(message.viewport.height)?message.viewport:{width:20000,height:20000};
   if(bounds.width<1||bounds.height<1||bounds.width>20000||bounds.height>20000||x>bounds.width-1||y>bounds.height-1)throw Error('Invalid viewport position.');
   const obstacles=Array.isArray(message.obstacles)?message.obstacles.slice(0,40).filter(r=>['left','right','top','bottom'].every(k=>Number.isFinite(r[k]))):[];
   if(session.mode==='keyboard')await delay(session.rhythm.lognormal(550,0.45,150,1200));
   session.mode='mouse';
   const rhythm=session.rhythm,target={x:Math.round(x),y:Math.round(y)};
   // One report: the pointer moves to a whole pixel and its last step is remembered.
   const report=async(point,buttons=0)=>{
    await send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x,y:point.y,buttons});
    if(point.x!==session.x||point.y!==session.y)session.step=[Math.sign(point.x-session.x),Math.sign(point.y-session.y)];
    session.x=point.x;session.y=point.y;
   };
   const stroke=async(to,size)=>{
    const began=performance.now();
    for(const point of rhythm.path({x:session.x,y:session.y},to,size,bounds,obstacles)){await delay(Math.max(0,began+point.at-performance.now()));await report(point);}
   };
   // The hand rests somewhere before the first movement: the pointer enters from
   // the toolbar side and drifts a little before the first deliberate move.
   if(!session.placed) {
    session.placed=true;
    const entry={x:Math.round(Math.max(0,Math.min(bounds.width,1600)-rhythm.uniform(30,150))),y:Math.round(rhythm.uniform(0,8))};
    session.x=entry.x;session.y=entry.y;await report({...entry});
    if(rhythm.random()>=0.3) {
     const angle=rhythm.uniform(0,2*Math.PI),reach=rhythm.uniform(15,70);
     await stroke({x:Math.round(Math.max(0,Math.min(bounds.width-1,entry.x+reach*Math.cos(angle)))),y:Math.round(Math.max(0,Math.min(bounds.height-1,entry.y+reach*Math.sin(angle))))},30);
     await delay(rhythm.lognormal(250,0.4,100,700));
    }
   }
   const distance=Math.hypot(target.x-session.x,target.y-session.y);
   if(distance>=0.5&&action==='wheel')await stroke(target,width);
   else if(distance>=0.5) {
    // A long movement often ends past or short of the target and then corrects.
    const plan=rhythm.random();
    if(distance>120&&plan<0.7) {
     const reach=Math.min(40,rhythm.uniform(0.03,0.08)*distance)*(plan<0.35?1:-1),ux=(target.x-session.x)/distance,uy=(target.y-session.y)/distance;
     await stroke({x:Math.round(Math.max(4,Math.min(bounds.width-5,target.x+ux*reach))),y:Math.round(Math.max(4,Math.min(bounds.height-5,target.y+uy*reach)))},width);
     await delay(rhythm.lognormal(60,0.4,20,200));
    }
    const left=Math.hypot(target.x-session.x,target.y-session.y);
    if(left<=12)await stroke(target,width);
    else {
     // Aimed movements mostly stop a little short, then finish in a straight line after a feedback delay.
     const spread=Math.max(0.6,Math.min(3,width/14)),ux=(target.x-session.x)/left,uy=(target.y-session.y)/left;
     const short=rhythm.uniform(0.5,2.5*spread)*(rhythm.random()<0.8?1:-0.6),side=rhythm.normal()*0.5*spread;
     const miss={x:Math.round(Math.max(0,Math.min(bounds.width-1,target.x-ux*short-uy*side))),y:Math.round(Math.max(0,Math.min(bounds.height-1,target.y-uy*short+ux*side)))};
     await stroke(miss,width);
     if(miss.x!==target.x||miss.y!==target.y) {
      await delay(rhythm.lognormal(170,0.3,120,300));
      const steps=Math.max(Math.abs(target.x-session.x),Math.abs(target.y-session.y)),from={x:session.x,y:session.y};
      for(let i=1;i<=steps;i++){await report({x:Math.round(from.x+(target.x-from.x)*i/steps),y:Math.round(from.y+(target.y-from.y)*i/steps)});await delay(rhythm.uniform(4,12));}
     }
    }
   }
   if(action==='move')await delay(rhythm.lognormal(90,0.45,30,400));
   if(action==='wheel') {
    if(!Number.isFinite(message.deltaY)||Math.abs(message.deltaY)>480)throw Error('Invalid scroll step.');
    for(const tick of rhythm.wheel(message.deltaY)){await send('Input.dispatchMouseEvent',{type:'mouseWheel',x:session.x,y:session.y,deltaX:0,deltaY:tick.delta});await delay(tick.gap);}
    await delay(rhythm.delay(180));
   }
   if(action==='click') {
    // A click that follows a movement rests on the control first, as after a hover.
    if(distance>=0.5)await delay(rhythm.lognormal(90,0.45,30,400));
    session.mouse={x:session.x,y:session.y,button:'left',clickCount:1};
    await send('Input.dispatchMouseEvent',{type:'mousePressed',...session.mouse,buttons:1});
    try {
     let release=performance.now()+rhythm.lognormal(85,0.3,50,200);
     // A pressing finger shifts the mouse a pixel or two the way the hand was moving,
     // kept well inside the control; the button comes up a moment after the last shift.
     const room=Math.min(3,Math.floor(width/2)-1);
     if(room>=1&&rhythm.random()<0.97) {
      const [dx,dy]=session.step[0]||session.step[1]?session.step:[0,1],origin={x:session.x,y:session.y};
      for(let step=1,count=Math.min(room,1+Math.floor(rhythm.random()*3));step<=count;step++) {
       if(step>1&&performance.now()+30>=release)break;
       await delay(rhythm.uniform(6,12));
       await report({x:origin.x+step*dx,y:origin.y+step*dy},1);
       session.mouse={...session.mouse,x:session.x,y:session.y};
      }
      release=Math.max(release,performance.now()+rhythm.uniform(25,45));
     }
     await delay(Math.max(0,release-performance.now()));
    } finally {await send('Input.dispatchMouseEvent',{type:'mouseReleased',x:session.mouse.x,y:session.mouse.y,button:'left',clickCount:1});session.mouse=null;}
   }
  } else if(action==='aim') {
   if(!['x','y','width','height'].every(k=>Number.isFinite(message[k]))||message.width<2||message.height<2||message.width>20000||message.height>20000)throw Error('Invalid target bounds.');
   return session.rhythm.aim(message);
  } else if(action==='key') {
   const key=message.key;
   const keys={Tab:9,Backspace:8,ArrowDown:40,ArrowUp:38,Home:36,...(session.workday&&{Enter:13,Escape:27})};
   if(!(key in keys)&&key!=='SelectAll')throw Error('Unsupported input key.');
   const params=key==='SelectAll'?{key:'a',code:'KeyA',windowsVirtualKeyCode:65,modifiers:2}:{key,code:key,windowsVirtualKeyCode:keys[key]};
   if(session.mode==='mouse')await delay(session.rhythm.lognormal(1300,0.5,500,4000));
   session.mode='keyboard';
   if(key==='SelectAll')await controlChord(params);
   else {session.key=params;await send('Input.dispatchKeyEvent',key==='Enter'?{type:'keyDown',...params,text:'\r'}:{type:'rawKeyDown',...params});
    try{await delay(session.rhythm.lognormal(65,0.3,30,150));}finally{await send('Input.dispatchKeyEvent',{type:'keyUp',...params});session.key=null;}}
  } else if(action==='pasteLinkedIn') {
   if(typeof message.text!=='string')throw Error('Invalid LinkedIn URL.');
   await check();await copyLinkedIn(message.text,check);
   const params={key:'v',code:'KeyV',windowsVirtualKeyCode:86,modifiers:2};
   if(session.mode==='mouse')await delay(session.rhythm.lognormal(1300,0.5,500,4000));
   session.mode='keyboard';await controlChord(params);
  } else if(action==='insert'&&session.workday) {
   // Long saved text arrives in one step, as a paste does.
   if(typeof message.text!=='string'||!message.text||message.text.length>20000)throw Error('Invalid text.');
   if(session.mode==='mouse')await delay(session.rhythm.lognormal(1300,0.5,500,4000));
   session.mode='keyboard';await send('Input.insertText',{text:message.text});
   await delay(session.rhythm.delay(250));
  } else if(action==='type') {
   // A stretch of text typed as a person does: overlapping key presses, uneven
   // gaps by finger and hand, and now and then a slip that is erased.
   if(typeof message.text!=='string'||!message.text||[...message.text].length>80||/[\x00-\x1f\x7f]/.test(message.text))throw Error('Invalid text.');
   if(session.mode==='mouse')await delay(session.rhythm.lognormal(1300,0.5,500,4000));
   session.mode='keyboard';
   await delay(Math.max(0,session.lastKeyAt+session.rhythm.lognormal(115,0.45,40,600)-performance.now(),session.lastKeyUp+15-performance.now()));
   const began=performance.now();
   try {
    for(const event of session.rhythm.keySchedule(message.text,message.slips===true)) {
     await delay(Math.max(0,began+event.at-performance.now()));
     if(event.down) {
      session.held.set(event.id,event.params);
      await send('Input.dispatchKeyEvent',{type:event.raw?'rawKeyDown':event.character?'keyDown':'rawKeyDown',...event.params});
      if(event.character)session.lastKeyAt=performance.now();
     } else {
      await send('Input.dispatchKeyEvent',{type:'keyUp',...event.params});
      session.held.delete(event.id);session.lastKeyUp=performance.now();
     }
    }
   } finally {
    if(sessions.get(tabId)===session) {
     for(const params of [...session.held.values()].reverse())await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',...params,modifiers:0});
     session.held.clear();
    }
   }
  } else if(action==='character') {
   if(typeof message.text!=='string'||[...message.text].length!==1||/[\x00-\x1f\x7f]/.test(message.text))throw Error('Invalid character.');
   const key=message.text,timing=session.rhythm.keyTiming(),descriptor=keyDescriptor(key),capital=descriptor.shift;
   const physical={key,code:descriptor.code,windowsVirtualKeyCode:descriptor.windowsVirtualKeyCode};
   if(session.mode==='mouse')await delay(session.rhythm.lognormal(1300,0.5,500,4000));
   session.mode='keyboard';
   await delay(Math.max(0,session.lastKeyAt+timing.interval-performance.now(),session.lastKeyUp+15-performance.now()));
   const modifiers=capital?8:0;
   try {
    if(capital){session.shift=true;await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,modifiers:8});await delay(timing.shiftLead);}
    session.key={...physical,modifiers};session.lastKeyAt=performance.now();
    await send('Input.dispatchKeyEvent',{type:'keyDown',...physical,text:key,unmodifiedText:descriptor.base,modifiers});
    await delay(timing.hold);
   } finally {
    if(sessions.get(tabId)===session){
     if(session.key)await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',...session.key});
     session.key=null;session.lastKeyUp=performance.now();
     if(session.shift){await delay(timing.shiftTail);await chrome.debugger.sendCommand({tabId},'Input.dispatchKeyEvent',{type:'keyUp',key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,modifiers:0});session.shift=false;session.lastKeyUp=performance.now();}
    }
   }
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
chrome.tabs.onActivated.addListener(({tabId,windowId})=>{
 for(const [id,session] of sessions)if(session.windowId===windowId&&id!==tabId)void stop(id);
});
chrome.windows?.onFocusChanged.addListener(windowId=>{
 if(windowId===chrome.windows.WINDOW_ID_NONE)return;
 for(const [id,session] of sessions)if(session.windowId!==windowId)void stop(id);
});

// Internal orchestration retains the original authenticated popup sender checks.
export {run as runBrowserInput};
export {startWorkday as startWorkdayInput,stop as stopBrowserInput,cancelled as cancelledInputs};
