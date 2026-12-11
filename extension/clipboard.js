// Offscreen documents cannot receive focus. Chrome's clipboard example uses
// a selected textarea and execCommand for this specific extension context.
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type!=='einer-copy-linkedin'||sender.id!==chrome.runtime.id||sender.tab)return;
 try {
  const url=new URL(message.text);
  if(!['https:','http:'].includes(url.protocol)||!(url.hostname==='linkedin.com'||url.hostname.endsWith('.linkedin.com'))||message.text.length>2048)throw Error('Invalid LinkedIn URL.');
  const field=document.getElementById('copy');field.value=message.text;field.select();
  try {if(!document.execCommand('copy'))throw Error('Could not copy the LinkedIn URL.');}
  finally {field.value='';}
  reply({ok:true});
 }catch(error){reply({ok:false,error:error.message});}
});
