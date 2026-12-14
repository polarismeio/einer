import {cachedProfiles} from './store.js';
import {requireAccess} from './backend.js';
import {workdayEntry,workdayPosting,workdayRegistrationRoute,chooseWorkdayAction} from './workday.js';

const pending=new Set();
async function start({tabId,url,profileId}){
 const posting=workdayEntry(url);
 if(!posting||!Number.isInteger(tabId))throw Error('Open a Workday job posting.');
 if(pending.has(tabId))throw Error('Workday is already opening.');
 pending.add(tabId);
 try{
  await requireAccess();
  const profile=profileId&&(await cachedProfiles()).find(item=>item.id===profileId);
  const email=profile?.email?.trim()||'';
  let phase=workdayPosting(url)?'initial':'manual',deadline=Date.now()+12000;
  while(Date.now()<deadline){
   const tab=await chrome.tabs.get(tabId);
   const registration=['manual','email','creating'].includes(phase);
   const sameJob=registration?workdayRegistrationRoute(posting,tab.url):workdayPosting(tab.url)===posting;
   if(!tab.active||!sameJob||(phase==='initial'&&tab.url!==url))
    throw Error('The job changed. Return to the posting and try again.');
   if(tab.status!=='loading'){
    const [response]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:chooseWorkdayAction,args:[tab.url,phase,email]});
    const action=response?.result;
    if(action==='register')return 'Review your email and finish creating your account on Workday.';
    if(action==='continue')return 'Continue on Workday.';
    if(action==='changed')throw Error('Return to the Workday job and try again.');
    if(['opened','manual','email','creating'].includes(action)){
     phase=action;
     deadline=Date.now()+12000;
    }
   }
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  if(['manual','email','creating'].includes(phase))return 'Continue registration on Workday.';
  throw Error(phase==='opened'?'Apply Manually was unavailable. Continue on Workday.':'Could not find Apply. Check the Workday page.');
 }finally{pending.delete(tabId);}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-workday-apply')return;
 start(message).then(status=>reply({status}),error=>reply({error:error.message}));
 return true;
});
