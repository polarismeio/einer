import {requireAccess} from './backend.js';
import {workdayPosting,chooseWorkdayAction} from './workday.js';

const pending=new Set();
async function start({tabId,url}){
 const posting=workdayPosting(url);
 if(!posting||!Number.isInteger(tabId))throw Error('Open a Workday job posting.');
 if(pending.has(tabId))throw Error('Workday is already opening.');
 pending.add(tabId);
 try{
  await requireAccess();
  let opened=false;
  const deadline=Date.now()+12000;
  while(Date.now()<deadline){
   const tab=await chrome.tabs.get(tabId);
   if(!tab.active||workdayPosting(tab.url)!==posting||(!opened&&tab.url!==url))
    throw Error('The job changed. Return to the posting and try again.');
   if(tab.status!=='loading'){
    const [response]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:chooseWorkdayAction,args:[tab.url,opened]});
    const action=response?.result;
    if(action==='manual')return 'Apply Manually selected. Continue on Workday.';
    if(action==='continue')return 'Continue on Workday.';
    if(action==='changed')throw Error('Return to the Workday job and try again.');
    if(action==='opened')opened=true;
   }
   await new Promise(resolve=>setTimeout(resolve,250));
  }
  throw Error(opened?'Apply Manually was unavailable. Continue on Workday.':'Could not find Apply. Check the Workday page.');
 }finally{pending.delete(tabId);}
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-workday-apply')return;
 start(message).then(status=>reply({status}),error=>reply({error:error.message}));
 return true;
});
