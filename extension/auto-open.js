(() => {
 if(globalThis.einerAutoOpen)return;
 globalThis.einerAutoOpen=true;
 let last='',checking=false;
 async function check(force=false){
  if(document.visibilityState!=='visible'||checking)return;
  const context=globalThis.einerJobContext?.();
  if(!context?.isJob){last='';return;}
  if(!force&&context.url===last)return;
  last=context.url;checking=true;
  try{await chrome.runtime.sendMessage({type:'einer-auto-open-job',url:context.url,force});}catch{last='';}
  finally{checking=false;}
 }
 chrome.runtime.onMessage.addListener(message=>{if(message?.type==='einer-check-auto-open')void check(true);});
 setInterval(()=>void check(),1500);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')void check(true);});
 void check();
})();
