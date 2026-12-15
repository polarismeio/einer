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
  func:(url,child,job)=>{
   const links=globalThis.einerControls?.applicationFrames();
   if(window!==top||location.href!==url||links?.length!==1||links[0]!==child)return false;
   if(!job)return true;
   try{
    const live=globalThis.einerJobDescription.capture();
    return ['url','title','company','description'].every(key=>live[key]===job[key]);
   }catch{return false;}
  },args:[frame.topUrl,frame.url,job||null]});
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
