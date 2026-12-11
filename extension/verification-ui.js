export function setupVerification({hasAccess,getTabId}) {
 const button=document.getElementById('verification-fill'),status=document.getElementById('verification-status');
 let target=null,busy=false,version=0,scanId=0;
 const paint=()=>{button.disabled=busy||!hasAccess()||!target||target.existing||!target.email||!target.company;document.getElementById('verification-controls').hidden=!target;};
 async function scan(snapshots){
  if(busy)return;const epoch=version,sequence=++scanId;const found=[];
  for(const snapshot of snapshots){
   try{const [result]=await chrome.scripting.executeScript({target:{tabId:getTabId(),documentIds:[snapshot.documentId]},func:()=>globalThis.einerVerification?.scan()});
    if(epoch!==version||sequence!==scanId||!hasAccess())return;
    if(result?.result)found.push({...result.result,documentId:snapshot.documentId});
   }catch{/* Frame navigated. */}
  }
  target=found.length===1?found[0]:null;
  if(target&&(!target.email||!target.company))status.textContent='Could not match the application email and company. Enter the code manually.';
  paint();
 }
 button.onclick=async()=>{
  if(button.disabled)return;busy=true;paint();const epoch=version;
  try{
   status.textContent='Checking Gmail…';const tab=await chrome.tabs.get(getTabId());
   const result=await chrome.runtime.sendMessage({type:'einer-verification-fill',tabId:tab.id,topUrl:tab.url,target});
   if(epoch!==version||!hasAccess())return;
   if(!result?.ok)throw Error(result?.error||'Could not fill the code.');
   if(result.result.filled){target.existing=true;status.textContent='✓ Code filled. Review and submit on the page.';}
   else status.textContent=result.result.message;
  }catch(error){if(epoch===version)status.textContent=error.message;}
  finally{if(epoch===version){busy=false;paint();}}
 };
 return {scan,reset(){version++;target=null;busy=false;status.textContent='';paint();}};
}
