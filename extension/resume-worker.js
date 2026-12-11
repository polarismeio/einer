import {requireAccess,resumeRequest,backendConnection} from './backend.js';
const busy=new Set();
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type!=='einer-resume-attach'||sender.url!==chrome.runtime.getURL('popup.html'))return;
 async function attach(){
  const {tabId,documentId,url,topUrl,documentKey,fieldId,fileId}=message;
  if(!Number.isInteger(tabId)||typeof documentId!=='string'||typeof documentKey!=='string'||typeof fieldId!=='string'||typeof fileId!=='string')throw Error('Scan the application again.');
  const target=new URL(url);
  if(target.protocol!=='https:'||!['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(target.hostname))throw Error('Open a Greenhouse application.');
  if(busy.has(tabId))throw Error('A resume attachment is already in progress.');
  busy.add(tabId);
  try {
   const session=await backendConnection();await requireAccess();
   const check=async()=>{
    const tab=await chrome.tabs.get(tabId);
    if(!tab.active||tab.url!==topUrl||(await backendConnection())?.token!==session?.token)throw Error('The tab or session changed. Return to the application and retry.');
    const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse?.resumeScan()});
    if(result?.result?.url!==url||result.result.documentKey!==documentKey||!result.result.fields.some(f=>f.id===fieldId&&!f.filename))throw Error('The resume field changed or already has a file. Scan again.');
   };
   await check();
   const file=await resumeRequest('/download',{id:fileId});
   await requireAccess();await check();
   const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:request=>globalThis.einerGreenhouse.attachResume(request),args:[{url,documentKey,id:fieldId,file}]});
   if(!result?.result)throw Error('Check the application to confirm its upload status.');
   return result.result;
  } finally {busy.delete(tabId);}
 }
 attach().then(result=>reply({ok:true,result}),error=>reply({ok:false,error:error.message||'Could not attach the resume.'}));
 return true;
});
