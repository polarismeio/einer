import {notionJob,requireAccess} from './backend.js';
export function setupSavedJob({hasAccess,getTabId,onChanged=()=>{},notify}) {
 const button=document.getElementById('attach');
 let saved=null,url='',version=0,busy=false,pending=true;
 function paint(){
  button.disabled=pending||busy||!hasAccess()||saved===null;
  button.setAttribute('aria-pressed',String(saved===true));
  button.setAttribute('aria-label',saved?'Remove this job row from Notion':'Save this job to Notion');
  button.querySelector('b').textContent=saved?'Remove':'Attach';
  button.querySelector('span').textContent=saved?'−':'+';
 }
 async function refresh(){
  if(!hasAccess()||busy||!Number.isInteger(getTabId()))return;
  const epoch=++version;
  try{
   const tab=await chrome.tabs.get(getTabId());
   if(tab.url!==url){url=tab.url;saved=null;paint();}
   if(!/^https?:\/\//i.test(url||''))return;
   const current=url,result=await notionJob('status',current);
   if(epoch!==version||!hasAccess()||(await chrome.tabs.get(getTabId())).url!==current)return;
   saved=typeof result.saved==='boolean'?result.saved:null;paint();
  }catch{if(epoch===version){saved=null;paint();}}
 }
 button.onclick=async()=>{
  if(button.disabled)return;
  busy=true;version++;const epoch=version,current=url;paint();
  try{
   await requireAccess();const tab=await chrome.tabs.get(getTabId());
   if(tab.url!==current||!tab.active)throw Error('The job page changed. Reopen Einer and retry.');
   const result=await notionJob(saved?'remove':'add',current);
   if(epoch!==version||!hasAccess())return;
   if((await chrome.tabs.get(getTabId())).url!==current)return;
   saved=result.saved;notify(result.message);onChanged();
  }catch(error){if(epoch===version){saved=null;notify(error.message);}}
  finally{if(epoch===version){busy=false;paint();if(saved===null)void refresh();}}
 };
 return {refresh,setPending(value){pending=value;paint();},reset(){version++;busy=false;saved=null;url='';paint();}};
}
