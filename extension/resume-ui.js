import {resumeRequest,requireAccess} from './backend.js';
export function setupResume({hasAccess}) {
 const folder=document.getElementById('resume-folder');
 const file=document.getElementById('resume-file'),choose=document.getElementById('resume-choose'),status=document.getElementById('drive-resume-status');
 let version=0,busy=false;
 async function refresh(){
  if(!hasAccess()||busy)return;const epoch=version;
  try{const data=await resumeRequest();if(epoch!==version||!hasAccess())return;
   folder.disabled=!data.connected||!data.file;
   file.textContent=data.file?.name||'Select Resume/template.docs once for this Chrome profile.';
   status.textContent=!data.connected?'Connect Google Drive first.':data.file&&!['application/vnd.google-apps.document','application/vnd.openxmlformats-officedocument.wordprocessingml.document'].includes(data.file.mimeType)?'Choose an editable Google document or DOCX template.':'Select the folder containing your template once. Job folders go inside Resume.';
  }catch(error){if(epoch===version)status.textContent=error.message;}
 }
 async function pick(action){
  if(!hasAccess()||busy)return;busy=true;choose.disabled=true;const epoch=version;
  try{await requireAccess();const result=await resumeRequest(action);const url=new URL(result.url);
   if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth')throw Error('Unexpected Google file chooser URL.');
   if(epoch===version&&hasAccess())await chrome.tabs.create({url:url.href});
  }catch(error){if(epoch===version)status.textContent=error.message;}
  finally{if(epoch===version){busy=false;choose.disabled=false;}}
 };
 choose.onclick=()=>pick('/choose');
 folder.onclick=()=>pick('/choose-folder');
 return {refresh,scan(){},reset(){version++;busy=false;folder.disabled=true;choose.disabled=false;file.textContent='Select Resume/template.docs once for this Chrome profile.';status.textContent='';}};
}
