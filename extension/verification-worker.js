import {backendConnection,requireAccess,verificationCode} from './backend.js';
const busy=new Set();
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-verification-fill')return;
 async function run(){
  const {tabId,topUrl,target}=message;
  if(!Number.isInteger(tabId)||!target||typeof target.documentId!=='string')throw Error('Scan the verification prompt again.');
  const url=new URL(target.url);
  if(url.protocol!=='https:'||!['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(url.hostname))throw Error('Open a Greenhouse application.');
  if(busy.has(tabId))throw Error('Already checking Gmail.');busy.add(tabId);
  try{
   const session=await backendConnection();await requireAccess();
   const check=async()=>{
    const tab=await chrome.tabs.get(tabId);
    if(!tab.active||tab.url!==topUrl||(await backendConnection())?.token!==session?.token)throw Error('The tab or session changed. Return to the application and retry.');
    const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[target.documentId]},func:()=>globalThis.einerVerification?.scan()});
    const current=result?.result;
    if(!current||current.key!==target.key||current.identity!==target.identity||current.existing||current.url!==target.url)throw Error('The verification prompt changed or already has a code. Scan again.');
    return current;
   };
   const current=await check();
   const result=await verificationCode({url:current.url,email:current.email,company:current.company,since:current.since});
   await requireAccess();await check();
   if(result.state!=='ready')return {filled:false,message:result.message};
   if(!/^[A-Za-z0-9]{8}$/.test(result.code))throw Error('Unsupported verification code. Enter it manually.');
   const [filled]=await chrome.scripting.executeScript({target:{tabId,documentIds:[target.documentId]},func:request=>globalThis.einerVerification.fill(request),args:[{url:target.url,key:target.key,identity:target.identity,code:result.code}]});
   if(!filled?.result?.filled)throw Error('Check the verification field on the page.');
   return {filled:true};
  }finally{busy.delete(tabId);}
 }
 run().then(result=>reply({ok:true,result}),error=>reply({ok:false,error:error.message||'Could not fill the code.'}));return true;
});
