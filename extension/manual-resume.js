import {applicationRequest,requireAccess,requireFullPosting,recoverPostingText,tailoringRequest} from './backend.js';
import {checkTailoredFile,checkTailoredDocx} from './tailored-file.js';
import {findDownload,findByHeading,rememberDownload} from './resume-downloads.js';
import {downloadResume} from './local-resume.js';

async function readPosting(tabId,url,progress){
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
 requireFullPosting(job);
 return {job,read};
}

// This action reads only the posting. It never calls the application or email controls.
export async function generateResume({tabId,url,profile,current,progress,pastedText}){
 const check=async()=>{
  const tab=await chrome.tabs.get(tabId);
  if(!current()||!tab.active||tab.url!==url)throw Error('Job or profile changed. Try again.');
 };
 await check();
 const owner=await requireAccess();
 await check();
 const existing=await findDownload(owner.email,profile,url,pastedText===undefined?{tabId,frameIds:[0]}:undefined);
 await check();
 if(existing)return {existing:true};
 let job,read;
 if(pastedText!==undefined){
  const text=pastedText.trim();
  if(text.length<100)throw Error('Paste the full job description with its title (at least 100 characters).');
  if(text.length>50000)throw Error('Keep the job description at or below 50,000 characters.');
  progress('Reading pasted description…');
  job={...await applicationRequest('/applications/extract-posting',{pastedText:text}),url};
  await check();
  requireFullPosting(job);
 }else{
  try{
   ({job,read}=await readPosting(tabId,url,progress));
  }catch(error){
   await check();
   if(error?.status===401||error?.status===403)throw error;
   return {needsDescription:true};
  }
 }
 const verify=async()=>{
  await check();
  if(!read)return; // A paste is a fixed snapshot independent of the page reader.
  const live=await read(false);
  if(!live||['title','company','description','url'].some(key=>live[key]!==job[key]))
   throw Error('The posting changed. Generate the résumé again.');
 };
 await check();
 if(await findByHeading(profile,job))return {existing:true};
 try{
  await verify();
 }catch(error){
  await check();
  if(!read)throw error;
  return {needsDescription:true};
 }
 progress(pastedText===undefined?'Preparing résumé for '+job.company+'…':'Preparing résumé…');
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
 return {downloadDocx,filename:download.downloadPath.split(/[\\/]/).pop()};
}
