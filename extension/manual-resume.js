import {requireAccess,recoverPostingText,tailoringRequest} from './backend.js';
import {checkTailoredFile,checkTailoredDocx,reviewSuffix} from './tailored-file.js';
import {findDownload,findByHeading,rememberDownload} from './resume-downloads.js';
import {downloadResume} from './local-resume.js';

// This action reads only the posting. It never calls the application or email controls.
export async function generateResume({tabId,url,profile,current,progress}){
 const check=async()=>{
  const tab=await chrome.tabs.get(tabId);
  if(!current()||!tab.active||tab.url!==url)throw Error('Job or profile changed. Try again.');
 };
 await check();
 const owner=await requireAccess();
 await check();
 const existing=await findDownload(owner.email,profile,url,{tabId,frameIds:[0]});
 await check();
 if(existing)return {existing:true};
 progress('Reading full job description…');
 const [injected]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},files:['job-description.js']});
 const target={tabId,documentIds:[injected.documentId]};
 const read=async initial=>{
  const [result]=await chrome.scripting.executeScript({target,args:[url,initial],func:async(expected,initial)=>{
   if(location.href!==expected)return null;
   try{
    const reader=globalThis.einerJobDescription;
    return initial?await reader.loadApplication():reader.capture();
   }catch{return null;}
  }});
  return result?.result;
 };
 const job=await read(true)||await recoverPostingText(target,url,progress);
 if(!job||job.url!==url)throw Error('Open a single job posting with a title, employer and description.');
 const verify=async()=>{
  await check();
  const live=await read(false);
  if(!live||['title','company','description','url'].some(key=>live[key]!==job[key]))
   throw Error('The posting changed. Generate the résumé again.');
 };
 await verify();
 if(await findByHeading(profile,job))return {existing:true};
 await verify();
 progress('Preparing résumé for '+job.company+'…');
 const page=new URL(url);
 const task=await tailoringRequest('',{...job,url:page.origin+page.pathname,profileId:profile.id,
  ...(profile.browserScoped!==true&&{legacyProfile:true})});
 let state=task;
 for(let i=0;state.state==='running'&&i<130;i++){
  await new Promise(resolve=>setTimeout(resolve,2000));
  await check();
  state=await tailoringRequest('/status',{id:task.id});
  if(state.id!==task.id)throw Error('Résumé task changed. Try again.');
  if(state.state==='running'&&state.message)progress(state.message);
 }
 if(!task.id||state.state!=='complete')throw Error(state.state==='failed'&&state.message||'Résumé unavailable. Try again shortly.');
 progress('Downloading résumé…');
 const file=checkTailoredFile(await tailoringRequest('/download',{id:task.id}),profile);
 if((await requireAccess()).email!==owner.email)throw Error('Account changed. Try again.');
 await verify();
 const download=await downloadResume(profile,file,job);
 await rememberDownload(owner.email,profile,url,job,download).catch(()=>{});
 // Retrieve the matching Word artifact on demand. It never enters the application upload.
 const downloadDocx=async()=>{
  await verify();
  if((await requireAccess()).email!==owner.email)throw Error('Account changed. Try again.');
  const word=checkTailoredDocx(await tailoringRequest('/download',{id:task.id,format:'docx'}),profile);
  if(word.id!==(file.docxId||file.id))throw Error('The résumé file changed. Generate again.');
  await verify();
  await downloadResume(profile,word,job);
 };
 return {downloadDocx,filename:download.downloadPath.split(/[\\/]/).pop(),note:reviewSuffix(file)};
}
