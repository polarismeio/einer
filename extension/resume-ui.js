import {resumeRequest,requireAccess} from './backend.js';
export function setupResume({hasAccess}) {
 const file=document.getElementById('resume-file'),choose=document.getElementById('resume-choose'),status=document.getElementById('resume-status');
 let version=0,busy=false;
 async function refresh(){
  if(!hasAccess()||busy)return;const epoch=version;
  try{const data=await resumeRequest();if(epoch!==version||!hasAccess())return;
   file.textContent=data.file?.name||'Select Resume/template.docs once for this Chrome profile.';
   status.textContent=!data.connected?'Connect Google Drive first.':data.file&&!['application/vnd.google-apps.document','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(data.file.mimeType)?'Choose an editable Google document or DOCX template.':'The original template stays unchanged.';
  }catch(error){if(epoch===version)status.textContent=error.message;}
 }
 choose.onclick=async()=>{
  if(!hasAccess()||busy)return;busy=true;choose.disabled=true;const epoch=version;
  try{await requireAccess();const result=await resumeRequest('/choose');const url=new URL(result.url);
   if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error('Unexpected Google file chooser URL.');
   if(epoch===version&&hasAccess())await chrome.tabs.create({url:url.href});
  }catch(error){if(epoch===version)status.textContent=error.message;}
  finally{if(epoch===version){busy=false;choose.disabled=false;}}
 };
 return {refresh,scan(){},reset(){version++;busy=false;choose.disabled=false;file.textContent='Select Resume/template.docs once for this Chrome profile.';status.textContent='';}};
}
