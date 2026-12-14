import {cachedProfiles} from './store.js';
import {requireAccess} from './backend.js';
import {workdayEntry,workdayPosting,workdayRegistrationRoute,chooseWorkdayAction} from './workday.js';

const pending=new Set();
const labels={
 initial:'Opening Workday…',opened:'Waiting for Apply Manually…',
 manual:'Waiting for the Workday sign-in options…',email:'Opening email sign-in…',
 creating:'Opening Create Account…'
};

async function restorePopup(tab){
 // Navigation can dismiss the toolbar popup. Filling never depends on it.
 try{
  if(!tab.active||!(await chrome.windows.get(tab.windowId)).focused)return;
  const popups=await chrome.runtime.getContexts({contextTypes:['POPUP'],windowIds:[tab.windowId]});
  if(!popups.length)await chrome.action.openPopup({windowId:tab.windowId});
 }catch{/* Chrome may prevent reopening. The status is available on the next click. */}
}

async function start({tabId,url,profileId}){
 if(!Number.isInteger(tabId))throw Error('Open a Workday job posting.');
 const key='workday:'+tabId;
 const prior=(await chrome.storage.session.get(key))[key];
 const posting=workdayEntry(url)||(prior?.expires>Date.now()&&workdayRegistrationRoute(prior.posting,url)&&prior.posting);
 if(!posting)throw Error('Open a Workday job posting.');
 if(pending.has(tabId))throw Error('Workday is already opening.');
 pending.add(tabId);
 const record=async (status,busy=false)=>{
  await chrome.storage.session.set({[key]:{posting,status,busy,expires:Date.now()+(busy?30000:300000)}});
  return status;
 };
 try{
  await requireAccess();
  const profile=profileId&&(await cachedProfiles()).find(item=>item.id===profileId);
  const email=profile?.email?.trim()||'';
  let phase=workdayPosting(url)?'initial':'manual',deadline=Date.now()+20000;
  let lastPage=url;
  await record(labels[phase],true);
  while(Date.now()<deadline){
   const tab=await chrome.tabs.get(tabId);
   if(!tab.active||!workdayRegistrationRoute(posting,tab.url))
    throw Error('The job changed. Return to the posting and try again.');
   if(tab.status!=='loading'){
    if(lastPage!==tab.url){
     lastPage=tab.url;
     if(!workdayPosting(tab.url)&&['initial','opened'].includes(phase))phase='manual';
     void restorePopup(tab);
    }
    let response;
    try{
     [response]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:chooseWorkdayAction,args:[tab.url,phase,email]});
    }catch(error){
     const current=await chrome.tabs.get(tabId);
     if(current.status!=='loading'&&current.url===tab.url)throw error;
    }
    const action=response?.result;
    if(action==='register'||action==='review'){
     const result=await record(action==='register'?
      'Email and password filled. Review the terms and finish registration on Workday.':
      'Check your email and password fields on Workday.');
     await restorePopup(tab);
     return result;
    }
    if(action==='continue')return await record('Continue on Workday.');
    if(action==='changed'&&(await chrome.tabs.get(tabId)).url===tab.url)
     throw Error('Return to the Workday job and try again.');
    if(['opened','manual','email','creating'].includes(action)){
     phase=action;
     deadline=Date.now()+20000;
     await record(labels[phase],true);
     if(action==='email')void restorePopup(tab);
    }
   }
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(['manual','email','creating'].includes(phase))return await record('Continue registration on Workday.');
  throw Error(phase==='opened'?'Apply Manually was unavailable. Continue on Workday.':'Could not find Apply. Check the Workday page.');
 }catch(error){
  await record(error.message||'Check the Workday page.');
  throw error;
 }finally{pending.delete(tabId);}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-workday-apply')return;
 start(message).then(status=>reply({status}),error=>reply({error:error.message}));return true;
});
