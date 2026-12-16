import {recoverPostingText} from './backend.js';

// A parent posting and its form have separate URLs and document lifetimes.
export function chooseApplication(results){
 const top=results.find(item=>item.frameId===0);
 const links=top?.result?.applicationFrames||[];
 if(!links.length)return null;
 if(links.length!==1)return {error:'Multiple application frames found. Open the intended application directly.'};
 const url=links[0];
 const children=results.filter(row=>row.frameId!==0&&row.result?.directChild&&row.result.url===url);
 const origin=new URL(url).origin;
 if(!children.length)return {origin,url};
 if(children.length!==1||!children[0].result.applicationControls)
  return {error:'Waiting for a single embedded application form. Check the page and retry.'};
 const {frameId,documentId,result}=children[0];
 return {origin,url,frameId,documentId,parentId:top.documentId,topUrl:top.result.url,hasPicker:result.hasPicker};
}

export async function checkEmbedding(tabId,frame,job){
 const [page]=await chrome.scripting.executeScript({
  target:{tabId,documentIds:[frame.parentId]},
  func:(url,child,job,greenhouse)=>{
   const links=greenhouse?globalThis.einerGreenhouse?.scan().frames:globalThis.einerControls?.applicationFrames();
   if(window!==top||location.href!==url||links?.length!==1||links[0]!==child)return false;
   if(!job)return true;
   try{
    const live=globalThis.einerJobDescription.capture();
    return ['url','title','company','description'].every(key=>live[key]===job[key]);
   }catch{return false;}
  },args:[frame.topUrl,frame.source||frame.url,job||null,!!frame.greenhouse]});
 if(!page?.result)throw Error('The job or embedded form changed. Press Apply again.');
}

export async function readParent(tabId,frame,progress){
 await checkEmbedding(tabId,frame);
 const target={tabId,documentIds:[frame.parentId]};
 await chrome.scripting.executeScript({target,files:['job-description.js']});
 const [page]=await chrome.scripting.executeScript({target,func:async()=>{
  try{return await globalThis.einerJobDescription.loadApplication();}catch{return null;}
 }});
 const job=page?.result||await recoverPostingText(target,frame.topUrl,progress);
 if(!job||job.url!==frame.topUrl)throw Error('Open one job description above the embedded form.');
 await checkEmbedding(tabId,frame,job);
 return job;
}

// Match a direct Greenhouse application to one visible, job-specific iframe.
export function greenhouseFrame(parent,child){
 if(!parent||!child?.result?.directChild||!parent.result?.url.startsWith('https://'))return null;
 const frames=parent.result.frames;
 if(frames?.length!==1)return null;
 const src=new URL(frames[0]),live=new URL(child.result.url);
 if(!/^https:\/\/(?:job-)?boards(?:\.eu)?\.greenhouse\.io$/.test(src.origin)||
    src.origin!==live.origin||src.username||src.password||live.username||live.password)return null;
 src.hash=live.hash='';
 if(src.href!==live.href)return null;
 const id=src.pathname.match(/^\/[^/]+\/jobs\/(\d+)\/?$/)?.[1]||
  (/^\/embed\/job_app\/?$/.test(src.pathname)&&src.searchParams.get('token'));
 const ids=new URL(parent.result.url).searchParams.getAll('gh_jid');
 if(!id||!/^\d+$/.test(id)||ids.length&&(ids.length!==1||ids[0]!==id))return null;
 return {parentId:parent.documentId,topUrl:parent.result.url,url:child.result.url,source:frames[0],greenhouse:true};
}
