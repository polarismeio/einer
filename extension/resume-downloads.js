import {jobLink} from './job.js';
import {workdayEntry} from './workday.js';
import {resumePath,localResume,workdayResumeKey} from './local-resume.js';
import {checkTailoredFile} from './tailored-file.js';
import {resumeRequest} from './backend.js';

export const alreadyDownloaded='Résumé already exists in Downloads/Einer.';

export function postingAddress(url){
 const page=new URL(workdayEntry(url)||jobLink(url));
 for(const key of [...page.searchParams.keys()]){
  if(/^utm_|^(?:gh_src|sourceTrackingId)$/i.test(key))page.searchParams.delete(key);
 }
 if(page.hostname==='apply.workable.com'){
  page.pathname=page.pathname.replace(/\/apply\/?$/,'/');
  page.searchParams.delete('autofill');
 }
 if(page.hostname==='jobs.ashbyhq.com')page.pathname=page.pathname.replace(/\/application\/?$/,'');
 if(/^jobs(?:\.eu)?\.lever\.co$/.test(page.hostname))page.pathname=page.pathname.replace(/\/apply\/?$/,'');
 page.searchParams.sort();
 return page.href;
}

// Keep an opaque lookup by posting, including requisition IDs in queries and fragments.
// Only a matching file from this account can be considered for automatic attachment.
async function indexKey(owner,profile,url){
 const input=[owner.toLowerCase(),profile.id,profile.name,postingAddress(url)];
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
 return 'resume-download:'+btoa(String.fromCharCode(...new Uint8Array(digest)));
}

export function matchesDownload(item,path){
 if(!item?.exists||item.state!=='complete'||item.fileSize===0)return false;
 const name=item.filename.replaceAll('\\','/');
 return name.endsWith('/'+path)||name.replace(/ \(\d+\)\.pdf$/,'.pdf').endsWith('/'+path);
}

async function recent(query,path){
 const find=async()=> (await chrome.downloads.search(query)).find(item=>matchesDownload(item,path));
 const first=await find();
 if(!first)return null;
 // Chrome starts its filesystem existence refresh asynchronously after search.
 await new Promise(resolve=>setTimeout(resolve,200));
 const item=await find();
 return item?{downloadId:item.id,downloadPath:item.filename}:null;
}

export async function findDownload(owner,profile,url,target){
 if(!chrome.downloads?.search||!profile?.name)return null;
 const index=await indexKey(owner,profile,url);
 const saved=(await chrome.storage.local.get(index))[index];
 if(saved){
  const hit=await recent({id:saved.downloadId},saved.path);
  if(hit)return {...hit,fileId:saved.fileId};
 }
 // Older downloads have no posting index. A path match can warn the user,
 // but can never authorize attaching an unrelated PDF with the same name.
 if(!target)return null;
 let heading;
 try{
  await chrome.scripting.executeScript({target,files:['job-description.js']});
  const [frame]=await chrome.scripting.executeScript({target,func:()=>globalThis.einerJobDescription.metadata()});
  heading=frame?.result;
 }catch{return null;}
 return findByHeading(profile,heading);
}

export async function findByHeading(profile,job){
 if(!job?.company||!job.title||!chrome.downloads?.search)return null;
 const path=resumePath(profile,'',job);
 const escape=part=>part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
 const pattern=path.slice(0,-4).split('/').map(escape).join('[/\\\\]');
 return recent({filenameRegex:'[/\\\\]'+pattern+'( \\(\\d+\\))?\\.pdf$',state:'complete',limit:10,orderBy:['-startTime']},path);
}

export async function templateInfo(){
 try{return (await resumeRequest()).file||null;}catch{return null;}
}

export async function saveDownload({owner,profile,url,job,template,file,taskId,download}){
 if(!Number.isInteger(download?.downloadId))return;
 const path=resumePath(profile,file.name,job);
 const index=await indexKey(owner,profile,url);
 const cacheKey=template?.id?await workdayResumeKey(owner,profile,{...job,url:postingAddress(url)},template):null;
 await localResume(owner,file.id,{...file,...download,cacheKey,taskId,jobUrl:jobLink(url),savedAt:Date.now()});
 await chrome.storage.local.set({[index]:{downloadId:download.downloadId,path,fileId:file.id}});
}

export async function verifiedDownload(hit,owner,profile,url,job,template){
 if(!hit?.fileId||!template?.id||!job?.description)return null;
 const saved=await localResume(owner,hit.fileId).catch(()=>null);
 if(!saved?.taskId||saved.downloadId!==hit.downloadId||saved.downloadPath!==hit.downloadPath||
  saved.cacheKey!==await workdayResumeKey(owner,profile,{...job,url:postingAddress(url)},template))return null;
 try{
  const {name,id,size,mimeType,base64,reviewNote}=checkTailoredFile(saved,profile);
  return {file:{name,id,size,mimeType,base64,reviewNote},task:{id:saved.taskId,state:'complete'}};
 }catch{return null;}
}
