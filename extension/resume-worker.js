import {localResume,waitForDownload} from './local-resume.js';
import {requireAccess,resumeRequest,backendConnection} from './backend.js';
const busy=new Set();
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html'))return;
 if(['einer-resume-local','einer-resume-save'].includes(message?.type)) {
  async function local(){
   if(typeof message.fileId!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(message.fileId))throw Error('Choose a resume first.');
   const session=await backendConnection(),identity=await requireAccess();
   const existing=await localResume(identity.email,message.fileId);
   if(message.type==='einer-resume-local')return {saved:Boolean(existing),name:existing?.name};
   if(!await chrome.permissions.contains({permissions:['downloads']}))throw Error('Allow resume downloads, then try again.');
   const file=await resumeRequest('/download',{id:message.fileId});
   if((await backendConnection())?.token!==session?.token)throw Error('Your session changed. Retry after signing in.');
   if(!file||file.id!==message.fileId||!['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(file.mimeType)||typeof file.base64!=='string'||file.base64.length>7*1024*1024)throw Error('Invalid resume download.');
   if(!Number.isInteger(file.size)||file.size<1||file.size>5*1024*1024||atob(file.base64).length!==file.size)throw Error('Invalid resume size.');
   const name=(file.name||'Resume.pdf').replace(/[\\/\x00-\x1f]/g,'_').replace(/^\.+/,'').slice(0,150);
   if(!name)throw Error('Invalid resume filename.');
   const id=await chrome.downloads.download({url:'data:'+file.mimeType+';base64,'+file.base64,filename:'Einer/'+name,saveAs:false,conflictAction:'uniquify'});
   const downloaded=await waitForDownload(id);
   if((await backendConnection())?.token!==session?.token)throw Error('Your session changed. The downloaded file remains in Downloads/Einer.');
   await localResume(identity.email,file.id,{...file,downloadId:id,downloadPath:downloaded.filename,savedAt:Date.now()});
   return {saved:true,name:file.name};
  }
  local().then(result=>reply({ok:true,result}),error=>reply({ok:false,error:error.message||'Could not save the resume locally.'}));
  return true;
 }
 if(message?.type!=='einer-resume-attach')return;
 async function attach(){
  const {tabId,documentId,url,topUrl,documentKey,fieldId,fileId}=message;
  if(!Number.isInteger(tabId)||typeof documentId!=='string'||typeof documentKey!=='string'||typeof fieldId!=='string'||typeof fileId!=='string')throw Error('Scan the application again.');
  const target=new URL(url);
  if(target.protocol!=='https:'||!['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(target.hostname))throw Error('Open a Greenhouse application.');
  if(busy.has(tabId))throw Error('A resume attachment is already in progress.');
  busy.add(tabId);
  try {
   const session=await backendConnection(),identity=await requireAccess();
   const check=async()=>{
    const tab=await chrome.tabs.get(tabId);
    if(!tab.active||tab.url!==topUrl||(await backendConnection())?.token!==session?.token)throw Error('The tab or session changed. Return to the application and retry.');
    const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse?.resumeScan()});
    if(result?.result?.url!==url||result.result.documentKey!==documentKey||!result.result.fields.some(f=>f.id===fieldId&&!f.filename))throw Error('The resume field changed or already has a file. Scan again.');
   };
   await check();
   const saved=await localResume(identity.email,fileId);
   if(!saved)throw Error('Download this resume locally first.');
   const {name,mimeType,size,base64}=saved;
   const file={name,mimeType,size,base64};
   await requireAccess();await check();
   const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:request=>globalThis.einerGreenhouse.attachResume(request),args:[{url,documentKey,id:fieldId,file}]});
   if(!result?.result)throw Error('Check the application to confirm its upload status.');
   return result.result;
  } finally {busy.delete(tabId);}
 }
 attach().then(result=>reply({ok:true,result}),error=>reply({ok:false,error:error.message||'Could not attach the resume.'}));
 return true;
});
