import {matchQuestions,rememberQuestions} from './question-engine.js';
import {checkEmbedding,readParent} from './embedded.js';
import {alreadyDownloaded,findDownload,saveDownload,templateInfo,verifiedDownload} from './resume-downloads.js';
import {letterTask} from './letter.js';
import {fillRemaining} from './form-assistant.js';
import {settledForm} from './form-progress.js';
import './vendor/phone.js';
import {buildValues,workableHistory} from './field-values.js';
import {openHostedApplication} from './hosted-navigation.js';
import {answersFor,category,directContractCompany,prompt} from './questions.js';
import {recoverPostingText,applicationRequest,backendConnection,requireAccess,tailoringRequest} from './backend.js';
import {cachedProfiles} from './store.js';
import {downloadResume} from './local-resume.js';
import {runBrowserInput} from './browser-input.js';
import {checkTailoredFile,reviewSuffix} from './tailored-file.js';
export const running=new Set();
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-tailored-apply')return;
 async function apply(){
  const {tabId,profileId,frameId}=message;
  let {documentId,url,topUrl,request}=message;
  if(!Number.isInteger(tabId)||typeof documentId!=='string'||typeof profileId!=='string'||!request)throw Error('Reopen Einer on the application.');
  const target=new URL(url);
  const child=message.customResume===true&&frameId>0&&typeof message.parentId==='string'
    ?{parentId:message.parentId,topUrl,url}:null;
  const postingUrl=new URL(child?topUrl:url);
  const custom=message.customResume===true&&(!!child||frameId===0&&topUrl===url);
  const workable=frameId===0&&url===topUrl&&target.origin==='https://apply.workable.com'&&/^\/[\w-]+\/j\/[\w-]+(?:\/apply)?\/?$/.test(target.pathname);
  const overview=target.origin==='https://jobs.ashbyhq.com'&&(frameId===0?topUrl===url:frameId>0&&topUrl!==url)&&/^\/[^/]+\/[^/]+\/?$/.test(target.pathname);
  const ashby=overview||target.hostname==='jobs.ashbyhq.com'&&/^\/[^/]+\/[^/]+\/application\/?$/.test(target.pathname);
  const zoho=frameId===0&&url===topUrl&&/^[a-z0-9-]+\.zohorecruit\.com$/i.test(target.host)&&/^\/jobs\/[^/]+\/\d+(?:\/[^/]+)?\/?$/.test(target.pathname);
  const jazz=frameId===0&&url===topUrl&&/^[a-z0-9-]+\.applytojob\.com$/i.test(target.host)&&/^\/apply\/[a-z0-9_-]+(?:\/[^/]+)?\/?$/i.test(target.pathname);
  if(target.protocol!=='https:'||!custom&&!workable&&!zoho&&!jazz&&!ashby&&!['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(target.hostname))throw Error('Open a Greenhouse, Ashby, Workable, Zoho Recruit or ApplyToJob application to generate and attach its resume.');
  if(running.has(tabId))throw Error('This application is already being prepared.');running.add(tabId);
  const record=state=>chrome.storage.session.set({['tailor-result:'+tabId]:{documentId,url,...state}});
  try{
   const origin=await chrome.tabs.get(tabId);
   if(!origin.active||origin.url!==topUrl)throw Error('The tab or session changed. Return to the application and retry.');
   const session=await backendConnection(),identity=await requireAccess();
   const selected=(await cachedProfiles()).find(p=>p.id===profileId);
   if(!selected)throw Error('Choose a saved profile first.');
   const snapshot=JSON.stringify(selected);
   const owner=identity.email,lookupUrl=child?topUrl:url;
   await record({status:'running',message:'Checking Downloads…'});
   const hit=message.downloadAllowed!==false&&await findDownload(owner,selected,lookupUrl,
    {tabId,documentIds:[child?child.parentId:documentId]});
   if(hit)await record({status:'running',message:alreadyDownloaded});
   if(zoho){
    await record({status:'running',message:'Opening Zoho Recruit application…'});
    const [opened]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:async(key,url)=>{
     const scan=globalThis.einerGreenhouse?.scan();
     return scan?.zoho&&scan.url===url&&scan.documentKey===key&&await globalThis.einerZoho.open();
    },args:[request.documentKey,url]});
    if(!opened?.result)throw Error('Open the Zoho application form and press Apply again.');
   }
   if(overview||workable&&!/\/apply\/?$/.test(target.pathname)){
    await record({status:'running',message:'Opening application…'});
    const page=await openHostedApplication({tabId,documentId,url,topUrl,documentKey:request.documentKey});
    documentId=page.documentId;
    url=topUrl=page.scan.url;
    request={...request,url,documentKey:page.scan.documentKey,values:buildValues(selected,page.scan.fields)};
   }
   const embedded=frameId>0&&!custom&&message.greenhouse?.url===url&&message.greenhouse.topUrl===topUrl?message.greenhouse:null;
   let job,resumeError,parentJob=false;
   const check=async()=>{
    if(embedded)await checkEmbedding(tabId,embedded,parentJob?job:null);
    if(child)await checkEmbedding(tabId,child,job);
    const tab=await chrome.tabs.get(tabId);
    if(custom&&!tab.active||tab.url!==topUrl||(await backendConnection())?.token!==session?.token)throw Error('The tab or session changed. Return to this job and press Apply again.');
    const choice=(await chrome.storage.session.get('fill-profile:'+tabId))['fill-profile:'+tabId];
    if(choice&&choice!==profileId)throw Error('The selected profile changed. Press Apply again.');
    if(JSON.stringify((await cachedProfiles()).find(p=>p.id===profileId))!==snapshot)throw Error('Your profile changed. Press Apply again.');
    const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:custom?()=>globalThis.einerControls?.resumeScan():()=>globalThis.einerGreenhouse?.resumeScan()});
    if(child&&result?.frameId!==frameId||!result?.result||result.result.url!==url||result.result.documentKey!==request.documentKey)throw Error('The application changed. Press Apply again.');
    return result.result;
   };
   await record({status:'running',message:'Checking current application fields…'});
   const readForm=()=>settledForm(async()=>{
    const resume=await check();
    const [form]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse.scan()});
    return {...resume,loading:resume.uploading,controls:form.result.fields};
   });
   const initial=custom?await check():await readForm();
   if(custom&&(initial.fields.length!==1||!initial.fields[0].ready||initial.fields[0].id!==request.id))
    throw Error('Check the résumé field on the application.');
   const keepResume=initial.attached||initial.fields.some(f=>f.filename);
   // A parser may replace controls. Import before taking the snapshot used to fill.
   const resumeFirst=zoho||workable;
   try{
    await record({status:'running',message:(hit?alreadyDownloaded+' ':'')+'Reading full job description…'});
    if(child)job=await readParent(tabId,child,message=>record({status:'running',message}));
    else{
     await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},files:['job-description.js']});
     const [capture]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:async()=>{
      try{
       await globalThis.einerWorkable?.loadApplication();
       return {job:globalThis.einerJobDescription.capture()};
      }catch(error){return {error:error.message};}
     }});
     job=capture?.result?.job;
     if(!job&&embedded){
      job=await readParent(tabId,embedded,message=>record({status:'running',message})).catch(()=>null);
      parentJob=!!job;
     }
     if(!job)job=await recoverPostingText({tabId,documentIds:[documentId]},url,message=>record({status:'running',message}));
     if(!job&&capture?.result?.error)throw Error(capture.result.error);
     if(!job||job.url!==(parentJob?topUrl:url))throw Error('The job description changed. Reopen Einer and retry.');
    }
    if(!keepResume&&initial.fields.length!==1)throw Error('No unique Resume/CV field found. Attach your resume manually.');
    if(!keepResume&&(message.downloadAllowed===false||!await chrome.permissions.contains({permissions:['downloads']})))throw Error('Allow downloads to save the generated resume locally.');
   }catch(error){
    if(child||resumeFirst&&!keepResume)throw error;
    resumeError=error;
   }
   await check();
   // Observe early failures even on sites that fill fields during generation.
   const prepared=custom&&message.prepared;
   if(prepared&&(!job||prepared.id!==request.id||prepared.posting.url!==postingUrl.origin+postingUrl.pathname||
     ['title','description','company','source'].some(key=>prepared.posting[key]!==job[key])))
    throw Error('The job or résumé field changed. Press Apply again.');
   const template=!keepResume&&!resumeError?await templateInfo():null;
   const saved=await verifiedDownload(hit,owner,selected,lookupUrl,job,template);
   if(prepared?.reuse&&saved?.task.id!==prepared.task.id)throw Error('The saved résumé changed. Press Apply again.');
   await check();
   const generation=keepResume?null:resumeError?Promise.resolve({error:resumeError}):
    saved?Promise.resolve(saved):prepared?Promise.resolve({task:prepared.task}):
    tailoringRequest('',{...job,...(custom&&{url:postingUrl.origin+postingUrl.pathname}),profileId,...(selected.browserScoped!==true&&{legacyProfile:true})})
     .then(task=>({task}),error=>({error}));
   // Keep the original document as the destination even if Chrome closes the popup.
   const runId=crypto.randomUUID();
   if(custom){
    const message=await uploadResume();
    await record({status:'complete',message});
    return {message};
   }
   let historyWarning="";
   let questionWarning='',payRequest;
   const imported=resumeFirst&&!keepResume?await uploadResume():null;
   const ready=imported?await readForm():initial;
   request={...request,values:buildValues(selected,ready.controls)};
   if(workable)request.history=workableHistory(selected);
   await record({status:'running',message:keepResume||resumeError||imported?'Filling application fields…':'Filling fields and preparing resume…'});
   const getResumeTask=()=>letterTask(generation,tailoringRequest,check,message=>record({status:'running',message}));
   const requestAnswer=async(path,payload)=>{
    if(path==='/applications/questions'){
     const resumeTaskId=await getResumeTask();
     if(resumeTaskId)payload={...payload,resumeTaskId};
    }
    if(path==='/applications/compensation')return payRequest??=applicationRequest(path,payload);
    return applicationRequest(path,payload);
   };
   let filled,switched=false;
   const activated=info=>{if(info.windowId===origin.windowId&&info.tabId!==tabId)switched=true;};
   // Closing the toolbar popup can briefly leave Chrome without a focused window.
   // Only a different browser window or tab indicates a switch.
   const focusChanged=id=>{if(id!==chrome.windows.WINDOW_ID_NONE&&id!==origin.windowId)switched=true;};
   const foreground=async()=>(await chrome.tabs.get(tabId)).active&&(await chrome.windows.getLastFocused()).id===origin.windowId&&!switched;
   const guard=(msg,source,respond)=>{
    if(msg?.type!=='einer-check-apply'||msg.runId!==runId||source.tab?.id!==tabId||source.documentId!==documentId)return;
    check().then(()=>respond(true),()=>respond(false));return true;
   };
   chrome.tabs.onActivated.addListener(activated);
   chrome.windows.onFocusChanged.addListener(focusChanged);
   chrome.runtime.onMessage.addListener(guard);
   try{
    const [scan]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse.scan()});
    const mappingTask=matchQuestions(scan.result.fields,selected,job,requestAnswer);
    if(job?.description&&scan.result.fields.some(f=>!f.occupied&&category(f.label)==='compensation')){
     void requestAnswer('/applications/compensation',{description:job.description}).catch(()=>{});
    }
    // Resolve explicit, approved employer questions during the initial fill.
    const direct=scan.result.fields.filter(f=>f.freeText&&directContractCompany(f.label));
    const {answers:localAnswers}=await answersFor(direct,selected,job,requestAnswer);
    if(!workable&&!zoho&&!ashby&&!jazz&&frameId===0&&await foreground()){
     const menus=scan.result.fields.filter(f=>f.choiceControl&&category(f.label)&&category(f.label)!=='compensation');
     const {answers:menuAnswers}=await answersFor(menus,selected,job,requestAnswer);
     await check();
     try{filled=await runBrowserInput({tabId,documentId,url,request:{...request,runId,menuAnswers:[...localAnswers,...menuAnswers]}},sender);}
     catch(error){
      await check();
      if(await foreground())throw error;
     }
    }
    if(!filled){
     await requireAccess();await check();
     const [result]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},
      func:request=>globalThis.einerGreenhouse.run(request),args:[{...request,runId,menuAnswers:localAnswers,inputToken:null,background:true}]});
     filled={result:result?.result};
     if(workable&&filled.result?.reviewHistory?.length)
      historyWarning=' Review '+filled.result.reviewHistory.join(' and ')+' on Workable.';
     if(!filled.result)throw Error('Could not fill the application. Check the form and try again.');
     if(frameId===0)await chrome.storage.session.set({['input-result:'+tabId]:{documentId,status:'complete',message:''}});
    }
    await check();
    const {mapping,failures}=await mappingTask;
    if(failures.size)questionWarning=' Some questions could not be classified. Retry Apply.';
    await check();
    // Greenhouse can replace controls while we wait for classification.
    // Re-read field IDs and occupied values only on the original application.
    const [latest]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse.scan()});
    if(latest?.result?.documentKey!==request.documentKey||latest.result.url!==url)throw Error('The application changed. Press Apply again.');
    filled.result=latest.result;
    for(const drafting of [false,true]){
     const fields=filled.result.fields.filter(field=>{
      if(field.kind||field.status!=='manual'||field.occupied)return false;
      const known=category(field.label)||mapping.get(field.label);
      return drafting?!known&&prompt(field):!!known;
     });
     if(!fields.length)continue;
     await record({status:'running',message:drafting?'Drafting written answers…':'Applying saved answers…'});
     const {answers,failed}=await answersFor(fields,selected,job,requestAnswer,mapping);
     if(failed)questionWarning=' Review unanswered questions on the page.';
     await check();
     if(!answers.length)continue;
     const [response]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:async data=>{
      if(data.job){
       const posting=globalThis.einerJobDescription.capture();
       if(['url','title','company','description'].some(key=>posting[key]!==data.job[key]))return null;
      }
      return globalThis.einerGreenhouse.answerQuestions(data);
     },args:[{answers,runId,url,job:parentJob?null:job||null,documentKey:request.documentKey,owner:profileId,background:true}]});
     if(response?.result){
      filled.result=response.result;
      await rememberQuestions(mapping,answers.filter(a=>filled.result.fields.some(f=>
       f.id===a.id&&f.label===a.label&&f.status==='filled')));
     }
     else questionWarning=' Review application questions.';
    }
    const report=await fillRemaining({tabId,documentId,url,profile:selected,job,parentJob,check,getResumeTask,
     progress:message=>record({status:'running',message})});
    if(report.failed||report.remaining.some(f=>f.required))questionWarning=' Review remaining questions on the application.';
    if(report.summary)questionWarning+=' '+report.summary;
    if(report.filled||workable){
     const [updated]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:()=>globalThis.einerGreenhouse.scan()});
     filled.result=updated.result;
     if(workable){
      const missing=filled.result.fields.filter(f=>f.missing&&!f.unavailable);
      if(missing.length){
       questionWarning+=' '+missing.length+' required field'+(missing.length===1?' needs':'s need')+' review.';
       if(missing.some(f=>f.kind==='workSample')&&!selected.github&&!selected.website)
        questionWarning+=' Add a GitHub or portfolio URL in Profile.';
      }
     }
    }
   }finally{
    chrome.tabs.onActivated.removeListener(activated);
    chrome.windows.onFocusChanged.removeListener(focusChanged);
    chrome.runtime.onMessage.removeListener(guard);
   }
   const live=await check();
   if(imported){
    if(!live.attached&&!live.fields.some(f=>f.filename))throw Error('The imported résumé was removed. Review the form before retrying.');
    await record({status:'complete',message:imported+historyWarning+questionWarning});
    return filled;
   }
   if(keepResume||live.attached||live.fields.some(f=>f.filename)){
    if(!live.attached&&!live.fields.some(f=>f.filename))throw Error('The résumé was removed. Check the form and press Apply again.');
    await record({status:'complete',message:'Existing résumé kept. Review the application.'+historyWarning+questionWarning});
    return filled;
   }
   const messageText=await uploadResume();
   await record({status:'complete',message:messageText+historyWarning+questionWarning});
   return filled;

   async function uploadResume(){
    await record({status:'running',message:'Checking resume status…'});
    const {task,error}=await generation;
    await check();
    if(error)throw error;
    let state=task.state==='running'?await tailoringRequest('/status',{id:task.id}):task,finished=false;
    for(let attempt=0;attempt<130;attempt++){
     await check();
     if(!task.id||state.id!==task.id)throw Error('Resume task changed. Press Apply again.');
     if(state.state==='complete'){finished=true;break;}
     if(state.state==='failed')throw Error(state.message||'Resume generation failed.');
     await record({status:'running',message:state.message||'Tailoring resume…'});
     await new Promise(resolve=>setTimeout(resolve,2000));
     state=await tailoringRequest('/status',{id:task.id});
    }
    if(state.id!==task.id)throw Error('Resume task changed. Press Apply again.');
    if(!finished&&state.state!=='complete')throw Error('The resume is still processing. Press Apply later to resume.');
    await requireAccess();await check();
    await record({status:'running',message:saved?alreadyDownloaded+' Reusing the verified PDF.':'Downloading tailored PDF…'});
    const {reviewNote,...file}=saved?saved.file:await tailoringRequest('/download',{id:task.id});
    checkTailoredFile(file,selected);
    // Attach the original bytes even if Chrome uniquifies the local filename.
    await check();
    if(!saved){
     const download=await downloadResume(selected,file,job);
     await saveDownload({owner,profile:selected,url:lookupUrl,job,template,file:{...file,reviewNote},taskId:task.id,download}).catch(()=>{});
    }
    await requireAccess();
    const current=await check();
    const field=current.fields[0],original=initial.fields[0];
    const sameWidget=field?.resumeWidget&&original.resumeWidget&&field.accept===original.accept;
    if(current.attached||current.uploading||current.fields.length!==1||field.filename||(field.id!==original.id&&!sameWidget))throw Error('The resume field changed or now contains a file. The generated PDF is saved in Downloads/Einer.');
    await record({status:'running',message:workable?'Importing résumé from My computer and waiting for Workable…':zoho?'Uploading résumé to Zoho and waiting for import…':'Attaching PDF to application…'});
    const [attached]=await chrome.scripting.executeScript({target:{tabId,documentIds:[documentId]},func:async request=>{
     try{
      if(request.embedded){
       if(parent!==top||window===top||location.href!==request.url)throw Error('The embedded application changed.');
       return request.custom?await globalThis.einerControls.attachResume(request):await globalThis.einerGreenhouse.attachResume(request);
      }
      const current=globalThis.einerJobDescription.capture();
      if(['url','company','title','description'].some(key=>current[key]!==request.job[key]))throw Error('Job posting changed. Press Apply again for this job.');
      if(request.custom)return await globalThis.einerControls.attachResume(request);
      return await globalThis.einerGreenhouse.attachResume(request);
     }
     catch(error){return {error:error.message};}
    },args:[{custom,embedded:!!child||parentJob,url,documentKey:request.documentKey,id:current.fields[0].id,file,job:child||parentJob?null:job}]});
    if(attached?.result?.error)throw Error(attached.result.error);
    if(!attached?.result)throw Error('Check the page to confirm its resume upload.');
    const confirmed=attached.result.status==='attached';

    if(attached.result.status==='unparsed')return 'Lever retained the PDF but could not read it. Review the fields before submitting.'+reviewSuffix({reviewNote});
    return (saved?alreadyDownloaded+' ':'')+(attached.result.status==='parsed'?'Résumé imported':confirmed?'Resume attached':'PDF selected')+' for '+job.company+' — '+job.title+(workable?'. Review and submit on Workable.':zoho?'. Review, complete any CAPTCHA and submit on Zoho Recruit.':jazz?'. Complete any Human Check and submit on ApplyToJob.':ashby?'. Review and submit on Ashby.':'. Review before Submit.')+reviewSuffix({reviewNote});
   }
  }catch(error){await record({status:'error',message:error.message||'Could not prepare this application.'});throw error;}
  finally{running.delete(tabId);}
 }
 apply().then(result=>reply({ok:true,...result}),error=>reply({ok:false,error:error.message}));return true;
});
