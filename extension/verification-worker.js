import {backendConnection,requireAccess,verificationCode} from './backend.js';
import {running} from './tailoring-worker.js';
const busy=new Set();
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||!['einer-verification-fill','einer-submit'].includes(message?.type))return;
 async function run(){
  const {tabId,topUrl,target}=message;
  if(!Number.isInteger(tabId)||!target||typeof target.documentId!=='string')throw Error('Scan the verification prompt again.');
  const url=new URL(target.url);
  if(url.protocol!=='https:'||!['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(url.hostname))throw Error('Open a Greenhouse application.');
  const submit=message.type==='einer-submit';
  if(busy.has(tabId)||submit&&running.has(tabId))throw Error('Wait for the current operation to finish.');
  busy.add(tabId);
  if(submit)running.add(tabId);
  const record=async (message,done=false)=>{
   if(submit)await chrome.storage.session.set({['submit-result:'+tabId]:{documentId:target.documentId,url:target.url,message,done}});
  };
  try{
   const origin=await chrome.tabs.get(tabId);
   if(!origin.active||origin.url!==topUrl)throw Error('The tab or session changed. Return to the application and retry.');
   const session=await backendConnection();await requireAccess();
   const destination={tabId,documentIds:[target.documentId]};
   let clickedSubmit=false;
   const inspect=async()=>{
    const tab=await chrome.tabs.get(tabId);
    if(clickedSubmit&&tab.url!==topUrl)throw Error('The page changed after Submit. Check Greenhouse for confirmation.');
    if(tab.url!==topUrl||(await backendConnection())?.token!==session?.token)throw Error('The tab or session changed. Return to the application and retry.');
    const [result]=await chrome.scripting.executeScript({target:destination,func:()=>({
     url:location.href,prompt:globalThis.einerVerification?.scan(),
     invalid:!!document.querySelector('#application-form [aria-invalid="true"],#application-form .error-message:not(:empty)')
    })}).catch(error=>{
     if(clickedSubmit)throw Error('The page changed after Submit. Check Greenhouse for confirmation.');
     throw error;
    });
    if(result?.result?.url!==target.url)throw Error('The page changed. Check the application status on Greenhouse.');
    return result.result;
   };
   let context={},prompt=target;
   if(submit){
    await record('Checking required fields…');
    const before=await inspect();
    prompt=before.prompt;
    if(!prompt||prompt.existing){
     const [clicked]=await chrome.scripting.executeScript({target:destination,func:request=>{
      try{return {context:globalThis.einerGreenhouse.submitApplication(request)};}
      catch(error){return {error:error.message};}
     },args:[{url:target.url,documentKey:target.documentKey}]});
     if(!clicked?.result?.context)throw Error(clicked?.result?.error||'Check the application on Greenhouse.');
     clickedSubmit=true;context=clicked.result.context;
     await record('Submit clicked. Waiting for Greenhouse…');
     if(prompt?.existing)return {message:'Submit clicked. Check Greenhouse for confirmation.'};
     for(let attempt=0;attempt<40;attempt++){
      await new Promise(resolve=>setTimeout(resolve,500));
      const page=await inspect();
      if(page.prompt){prompt=page.prompt;break;}
      if(page.invalid)throw Error('Greenhouse flagged a field. Correct it on the page.');
     }
     if(!prompt)return {message:'Submit clicked. Check Greenhouse for confirmation.'};
    }
    if(prompt.existing)throw Error('The verification field already has a code. Check Greenhouse.');
    await record('Waiting for the Greenhouse email…');
   }
   const check=async()=>{
    const current=(await inspect()).prompt;
    if(!current||current.key!==prompt.key||current.identity!==prompt.identity||current.existing||current.url!==target.url)throw Error('The verification prompt changed or already has a code. Scan again.');
    return current;
   };
   let result;
   for(let attempt=0;attempt<(submit?12:1);attempt++){
    const current=await check();
    const email=current.email||context.email,company=current.company||context.company;
    if(!email||!company||(context.email&&context.email.toLowerCase()!==email.toLowerCase())||(context.company&&context.company!==company))
     throw Error('Check the application email and company. Enter the code manually.');
    result=await verificationCode({url:current.url,email,company,since:current.since});
    if(result.state!=='not_found'||!submit||attempt===11)break;
    await new Promise(resolve=>setTimeout(resolve,5000));
   }
   await requireAccess();await check();
   if(result.state!=='ready')return {filled:false,message:result.message};
   if(!/^[A-Za-z0-9]{8}$/.test(result.code))throw Error('Unsupported verification code. Enter it manually.');
   const [filled]=await chrome.scripting.executeScript({target:{tabId,documentIds:[target.documentId]},func:request=>globalThis.einerVerification.fill(request),args:[{url:target.url,key:prompt.key,identity:prompt.identity,code:result.code}]});
   if(!filled?.result?.filled)throw Error('Check the verification field on the page.');
   return {filled:true,message:'Code filled. Check Greenhouse for confirmation or a final Verify button.'};
  }finally{busy.delete(tabId);if(submit)running.delete(tabId);}
 }
 const finish=async response=>{
  if(message.type==='einer-submit'&&message.target&&!busy.has(message.tabId)){
   const {url,documentId}=message.target;
   await chrome.storage.session.set({['submit-result:'+message.tabId]:{url,documentId,message:response.error||response.result?.message,done:true}});
  }
  reply(response);
 };
 run().then(result=>finish({ok:true,result}),error=>finish({ok:false,error:error.message||'Could not complete verification.'}));return true;
});
