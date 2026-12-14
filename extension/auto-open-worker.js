import {panelOpen} from './workday-panel.js';
const origins=['http://*/*','https://*/*'],scriptId='einer-auto-open';
const opening=new Set(),recent=new Map();
export async function configureAutoOpen(){
 const allowed=await chrome.permissions.contains({origins});
 const registered=await chrome.scripting.getRegisteredContentScripts({ids:[scriptId]});
 if(!allowed){if(registered.length)await chrome.scripting.unregisterContentScripts({ids:[scriptId]});return;}
 const script={id:scriptId,matches:origins,js:['job-context.js','auto-open.js'],runAt:'document_idle'};
 if(registered.length)await chrome.scripting.updateContentScripts([script]);
 else await chrome.scripting.registerContentScripts([script]);
 const tabs=await chrome.tabs.query({url:origins});
 await Promise.allSettled(tabs.map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id},files:script.js})));
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type==='einer-enable-auto-open'&&sender.url===chrome.runtime.getURL('popup.html')){
  configureAutoOpen().then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
 }
 if(message?.type!=='einer-auto-open-job'||sender.frameId!==0||!sender.tab?.id)return;
 async function open(){
  const tab=await chrome.tabs.get(sender.tab.id);
  if(!tab.active||tab.url!==message.url||!/^https?:\/\//i.test(tab.url||'')||opening.has(tab.id))return;
  if(!await chrome.permissions.contains({origins}))return;
  const window=await chrome.windows.get(tab.windowId);if(!window.focused)return;
  const key='auto-open:'+tab.id,mark=sender.documentId+':'+tab.url;
  if(!message.force&&(await chrome.storage.session.get(key))[key]===mark)return;
  const prior=recent.get(tab.id);
  if(opening.has(tab.id)||(prior?.mark===mark&&Date.now()-prior.time<1000))return;
  opening.add(tab.id);recent.set(tab.id,{mark,time:Date.now()});
  try{
   const [context]=await chrome.scripting.executeScript({target:{tabId:tab.id,documentIds:[sender.documentId]},func:()=>globalThis.einerJobContext?.()});
   if(!context?.result?.isJob||context.result.url!==tab.url)return;
   const current=await chrome.tabs.get(tab.id);if(!current.active||current.url!==tab.url)return;
   if(await panelOpen(tab.id))return;
   await chrome.action.openPopup({windowId:tab.windowId});
   await chrome.storage.session.set({[key]:mark});
  }finally{opening.delete(tab.id);}
 }
 open().then(()=>reply({ok:true}),()=>reply({ok:false}));return true;
});
chrome.tabs.onActivated.addListener(({tabId})=>{void chrome.tabs.sendMessage(tabId,{type:'einer-check-auto-open'}).catch(()=>{});});
chrome.tabs.onRemoved.addListener(tabId=>{recent.delete(tabId);void chrome.storage.session.remove('auto-open:'+tabId);});
chrome.permissions.onAdded.addListener(()=>void configureAutoOpen().catch(()=>{}));
chrome.permissions.onRemoved.addListener(()=>void configureAutoOpen().catch(()=>{}));
chrome.runtime.onInstalled.addListener(()=>void configureAutoOpen().catch(()=>{}));
chrome.runtime.onStartup.addListener(()=>void configureAutoOpen().catch(()=>{}));
void configureAutoOpen().catch(()=>{});
