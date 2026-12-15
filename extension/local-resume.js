import {safeName} from './tailored-file.js';

// Chrome accepts paths relative to its configured downloads directory.
function component(value,limit){
 const part=safeName(value,limit).replace(/[ .]+$/,'');
 return /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i.test(part)?'_'+part:part;
}
export function resumePath(profile,name){
 if(!profile?.name?.trim())throw Error('Select a named profile before downloading a résumé.');
 return 'Einer/'+component(profile.name,100)+'/'+component(name,150);
}

export async function downloadResume(profile,file){
 const id=await chrome.downloads.download({
  url:'data:'+file.mimeType+';base64,'+file.base64,
  filename:resumePath(profile,file.name||'Resume.pdf'),saveAs:false,conflictAction:'uniquify'
 });
 const item=await waitForDownload(id);
 return {downloadId:id,downloadPath:item.filename};
}

// Resume bytes stay in this Chrome profile's extension-origin IndexedDB.
const open = () => new Promise((resolve,reject)=>{
 const request=indexedDB.open('einer-local-resumes',1);
 request.onupgradeneeded=()=>request.result.createObjectStore('files',{keyPath:'key'});
 request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
});
export async function localResume(owner,id,value) {
 const db=await open();
 try{return await new Promise((resolve,reject)=>{
  const tx=db.transaction('files',value===undefined?'readonly':'readwrite'),store=tx.objectStore('files');
  const key=owner.toLowerCase()+':'+id;
  const request=value===undefined?store.get(key):store.put({...value,key,owner:owner.toLowerCase(),id});
  tx.oncomplete=()=>resolve(value===undefined?request.result:value);
  tx.onabort=()=>reject(tx.error||new Error('Local resume storage unavailable.'));
 });}finally{db.close();}
}

export async function waitForDownload(id,downloads=chrome.downloads,timeout=60000) {
 return new Promise((resolve,reject)=>{
  let settled=false;
  const finish=(error,item)=>{if(settled)return;settled=true;clearTimeout(timer);downloads.onChanged.removeListener(changed);error?reject(error):resolve(item);};
  const check=async()=>{
   try{const [item]=await downloads.search({id});
    if(!item||item.state==='interrupted')return finish(new Error('Resume download did not finish. Try again.'));
    if(item.state==='complete')finish(null,item);
   }catch(error){finish(error);}
  };
  const changed=delta=>{if(delta.id===id&&delta.state)void check();};
  const timer=setTimeout(()=>finish(new Error('Resume download is still pending. Complete it in Chrome and retry.')),timeout);
  downloads.onChanged.addListener(changed);void check();
 });
}

// Workday job URLs have already been stripped of tracking and application suffixes.
// Store a digest, never the application details or PDF bytes, in Chrome settings.
export async function workdayResumeKey(owner,profile,job,template){
 const input=[owner.toLowerCase(),profile,job.url,job.title,job.company,job.description,
  template?.id,template?.modifiedTime,template?.version];
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(input)));
 return 'workday-resume:'+btoa(String.fromCharCode(...new Uint8Array(digest)));
}
