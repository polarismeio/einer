import {resumeRequest,requireAccess} from './backend.js';
export function setupResume({hasAccess,getTabId}) {
 const $=id=>document.getElementById(id);
 let file=null,localReady=false,targets=[],busy=false,version=0,scanVersion=0;
 function paint(){
  $('resume-file').textContent=file?.name||'Choose a resume from your connected Drive.';
  $('resume-attach').disabled=busy||!hasAccess()||!file||!localReady||targets.length!==1||Boolean(targets[0].field.filename);
  $('resume-choose').disabled=busy||!hasAccess();
  $('resume-download').disabled=busy||!hasAccess()||!file;
  $('resume-download').textContent=localReady?'Update local copy':'Download resume';
 }
 async function refresh(){
  if(!hasAccess()||busy)return;
  const epoch=version;
  try{const data=await resumeRequest();if(epoch!==version||!hasAccess())return;file=data.file;localReady=false;
   if(file){const cached=await chrome.runtime.sendMessage({type:'einer-resume-local',fileId:file.id});if(epoch!==version||!hasAccess())return;localReady=cached?.ok&&cached.result.saved;}
   if(!data.connected)$('resume-status').textContent='Connect Google Drive in Settings.';
   paint();
  }catch(error){if(epoch===version)$('resume-status').textContent=error.message;}
 }
 async function scan(snapshots){
  if(busy)return;
  const epoch=version,scan=++scanVersion;targets=[];paint();
  for(const snapshot of snapshots){
   try{
    const [found]=await chrome.scripting.executeScript({target:{tabId:getTabId(),documentIds:[snapshot.documentId]},func:()=>globalThis.einerGreenhouse?.resumeScan()});
    if(epoch!==version||scan!==scanVersion||!hasAccess())return;
    for(const field of found?.result?.fields||[])targets.push({documentId:snapshot.documentId,url:found.result.url,documentKey:found.result.documentKey,field});
   }catch{/* A frame may have navigated during the scan. */}
  }
  if(targets.length===0)$('resume-status').textContent='No Resume/CV field found. Open the application form and reopen Einer.';
  else if(targets.length>1)$('resume-status').textContent='Multiple Resume/CV fields found. Choose the correct field on the page manually.';
  else if(targets[0].field.filename)$('resume-status').textContent='On the page: '+targets[0].field.filename+'. Review its upload status.';
  else if($('resume-status').textContent.startsWith('No Resume/CV')||$('resume-status').textContent.startsWith('On the page:'))$('resume-status').textContent='';
  paint();
 }
 $('resume-choose').onclick=async()=>{
  if(!hasAccess()||busy)return;busy=true;paint();const epoch=version;
  try{await requireAccess();const result=await resumeRequest('/choose');const url=new URL(result.url);
   if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error('Unexpected Google Picker URL.');
   if(epoch!==version||!hasAccess())return;
   await chrome.tabs.create({url:url.href});
  }catch(error){if(epoch===version)$('resume-status').textContent=error.message;}finally{if(epoch===version){busy=false;paint();}}
 };
 $('resume-download').onclick=async()=>{
  if(!hasAccess()||busy||!file)return;
  const permission=chrome.permissions.request({permissions:['downloads']});
  busy=true;paint();const epoch=version;
  try{
   if(!await permission)throw Error('Allow downloads to save the resume on this computer.');
   if(epoch!==version||!hasAccess()||!file)return;
   $('resume-status').textContent='Downloading resume…';
   const result=await chrome.runtime.sendMessage({type:'einer-resume-save',fileId:file.id});
   if(epoch!==version||!hasAccess())return;
   if(!result?.ok)throw Error(result?.error||'Could not save the resume.');
   localReady=true;$('resume-status').textContent='Saved in Downloads/Einer. Ready to attach.';
  }catch(error){if(epoch===version)$('resume-status').textContent=error.message;}
  finally{if(epoch===version){busy=false;paint();}}
 };
 $('resume-attach').onclick=async()=>{
  if(!hasAccess()||busy||!file||!localReady||targets.length!==1)return;
  busy=true;paint();const epoch=version;
  try{
   const target=targets[0],tab=await chrome.tabs.get(getTabId());
   $('resume-status').textContent='Attaching resume…';
   const result=await chrome.runtime.sendMessage({type:'einer-resume-attach',tabId:tab.id,topUrl:tab.url,documentId:target.documentId,url:target.url,documentKey:target.documentKey,fieldId:target.field.id,fileId:file.id});
   if(!result?.ok)throw Error(result?.error||'Could not attach the resume.');
   if(epoch===version){target.field.filename=result.result.name;$('resume-status').textContent='✓ '+result.result.name+' selected on the page. Review its upload status.';}
  }catch(error){if(epoch===version)$('resume-status').textContent=error.message;}finally{if(epoch===version){busy=false;paint();}}
 };
 return {refresh,scan,reset(){version++;busy=false;file=null;localReady=false;targets=[];$('resume-status').textContent='';paint();}};
}
