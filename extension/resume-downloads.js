import {jobLink} from './job.js';
import {workdayEntry} from './workday.js';
import {resumePath} from './local-resume.js';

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
// Keep the index separate for each profile and signed-in account.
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
  if(hit)return hit;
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

export async function rememberDownload(owner,profile,url,job,download){
 if(!Number.isInteger(download?.downloadId))return;
 const index=await indexKey(owner,profile,url);
 const path=resumePath(profile,'',job);
 await chrome.storage.local.set({[index]:{downloadId:download.downloadId,path}});
}
