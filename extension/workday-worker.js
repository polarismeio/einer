import {profileTemplate} from "./profile-template.js";
import {matchQuestions,rememberQuestions} from './question-engine.js';
import {fillRemaining} from './form-assistant.js';
import {settledForm} from './form-progress.js';
// Runs a Workday application from the posting to its Review page. It stops at
// anything only the applicant can do, and never presses Submit.
import './vendor/phone.js';
import {cachedProfiles} from './store.js';
import {recoverPostingText,applicationRequest,requireAccess,resumeRequest,tailoringRequest,workdayLink} from './backend.js';
import {screeningKey} from './workday-screening.js';
import {answersFor} from './questions.js';
import {alreadyDownloaded,findDownload,findByHeading,rememberDownload} from './resume-downloads.js';
import {localResume,downloadResume,workdayResumeKey} from './local-resume.js';
import {checkTailoredFile} from './tailored-file.js';
import {sameWorkdayJob,workdayEntry,workdayPosting,workdayRegistrationRoute,workdayActivationLink,chooseWorkdayAction} from './workday.js';
import {workdayAccount,saveWorkdayAccount,newPassword} from './workday-account.js';
import {languageKey,languageRow,disabilityChoice,educationMatches,standardAnswer,requiredAgreement,requiredWorkAnswers} from './workday-values.js';
import {startWorkdayInput,stopBrowserInput,cancelledInputs} from './browser-input.js';
import {humanCheck} from './challenge.js';

const pending=new Set();
const labels={
 initial:'Opening Workday…',opened:'Waiting for Autofill with Resume…',
 autofill:'Waiting for Workday résumé import or sign-in…',email:'Opening email sign-in…',
 creating:'Opening Create Account…'
};
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const list=names=>names.slice(0,6).join(', ')+(names.length>6?` and ${names.length-6} more`:'');

const acting=new Set(['continueImport','tap','press','signIn','register','fill','add','next','submit']);
// Call one workday-form.js operation in the current top document.
async function page(tabId,operation,...args){
 const target={tabId,frameIds:[0]};
 await chrome.scripting.executeScript({target,files:['application-options.js','workday-form.js']});
 const run=async(name,values)=>(await chrome.scripting.executeScript({target,
  func:(method,list)=>globalThis.einerWorkdayForm[method](...list),args:[name,values]}))[0]?.result;
 if(acting.has(operation)){
  if(cancelledInputs.has(tabId))throw Error('Stopped. Press Apply to continue from this page.');
  // In a background tab, or while DevTools blocks it, controls are set directly.
  const session=await startWorkdayInput(tabId).catch(()=>null);
  await run('use',[session?.token||null]);
 }
 return run(operation,args);
}

// The description is only on the posting, so keep it for the resume step.
async function jobFor(tabId,posting,url){
 const name='workday-job:'+posting;
 if(workdayPosting(url)===posting&&!/\/apply\/?$/i.test(new URL(url).pathname)){
  const target={tabId,frameIds:[0]};
  await chrome.scripting.executeScript({target,files:['job-description.js']});
  const [response]=await chrome.scripting.executeScript({target,func:()=>{try{return globalThis.einerJobDescription.capture();}catch{return null;}}});
  const captured=response?.result||await recoverPostingText(target,url).catch(()=>null);
  if(captured){
   const job={...captured,url:posting};
   await chrome.storage.local.set({[name]:job});
   return job;
  }
 }
 return (await chrome.storage.local.get(name))[name]||null;
}

// Direct entry after a restart may have no stored job description.
async function recoverPosting(posting,windowId){
 const source=await chrome.tabs.create({windowId,active:false,url:posting});
 try{
  for(let i=0;i<32;i++){
   await sleep(400);
   const tab=await chrome.tabs.get(source.id);
   if(tab.status!=='complete')continue;
   if(!workdayPosting(tab.url)||!sameWorkdayJob(posting,tab.url))break;
   const job=await jobFor(source.id,workdayPosting(tab.url),tab.url).catch(()=>null);
   if(job){
    const restored={...job,url:posting};
    await chrome.storage.local.set({['workday-job:'+posting]:restored});
    return restored;
   }
  }
 }finally{
  const tab=await chrome.tabs.get(source.id).catch(()=>null);
  if(tab&&!tab.active&&sameWorkdayJob(posting,tab.url))await chrome.tabs.remove(source.id).catch(()=>{});
 }
 return null;
}

function startResume(job,profile){
 if(!job)return Promise.resolve({error:Error('Start from the job posting so Einer can read its description.')});
 return tailoringRequest('',{...job,profileId:profile.id,...(profile.browserScoped!==true&&{legacyProfile:true})})
  .then(task=>({task}),error=>({error}));
}

async function tailoredFile(generation,profile,job,progress,owner,cacheKey){
 const {task,error}=await generation;
 if(error)throw error;
 let state=task;
 for(let attempt=0;attempt<130&&state.state!=='complete';attempt++){
  if(!task.id||state.id!==task.id)throw Error('Resume task changed. Press Apply again.');
  if(state.state==='failed')throw Error(state.message||'Resume generation failed.');
  await progress(state.message||'Tailoring resume…');
  await sleep(2000);
  state=await tailoringRequest('/status',{id:task.id});
 }
 if(state.state!=='complete'||state.id!==task.id)throw Error('The resume is still processing. Press Apply again shortly.');
 const file=checkTailoredFile(await tailoringRequest('/download',{id:task.id}),profile);
 if((await requireAccess()).email!==owner)throw Error('The account changed. Press Apply again.');
 const metadata={taskId:task.id,jobUrl:job.url,cacheKey,savedAt:Date.now()};
 // A local copy is a convenience; attaching does not depend on it.
 try{
  if(await chrome.permissions.contains({permissions:['downloads']})){
   Object.assign(metadata,await downloadResume(profile,file,job));
   await rememberDownload(owner,profile,job.url,job,metadata);
  }
 }catch{/* The extension can still save the PDF when Downloads is unavailable. */}
 try{
  await localResume(owner,file.id,{...file,...metadata});
  await chrome.storage.local.set({[cacheKey]:file.id});
 }catch{/* A full local cache should not block this application. */}
 return {...file,...metadata};
}

async function loaded(tabId){
 for(let attempt=0;attempt<80;attempt++){
  await sleep(250);
  if((await chrome.tabs.get(tabId)).status==='complete')return;
 }
}

// Cloudflare's "verify you are human" belongs to the person at the keyboard.
// Einer lets go of the page, waits for them to pass it, and carries on. It
// reads the page only and never clicks or types into the check.
async function checkState(tabId){
 const [result]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:humanCheck}).catch(()=>[]);
 return result?.result||'';
}
const blockedMessage='Cloudflare blocked this connection, which is not a check you can complete. Try again later or from another network, then press Apply.';
// Resolves true when it had to wait, so the caller re-reads the page.
async function waitForHumanCheck(tabId,posting,record,limit={left:8}){
 let state=await checkState(tabId);
 if(!state)return false;
 if(state==='blocked')throw Error(blockedMessage);
 if(--limit.left<0)throw Error('Cloudflare keeps asking for the check. Complete it, then press Apply again.');
 // Nothing of Einer's is attached while the person works on the page.
 await stopBrowserInput(tabId);
 const until=Date.now()+600000;
 while(state==='check'){
  if(cancelledInputs.has(tabId))throw Error('Stopped. Press Apply to continue from this page.');
  if(Date.now()>until)throw Error('The Cloudflare check was not completed. Complete it, then press Apply again.');
  await record('Cloudflare is asking you to verify you are human. Complete the check in this tab. Einer continues when it clears.',true);
  await sleep(1500);
  const tab=await chrome.tabs.get(tabId);
  if(!workdayRegistrationRoute(posting,tab.url))throw Error('The job changed. Return to the application and try again.');
  state=tab.status==='loading'?'check':await checkState(tabId);
  if(state==='blocked')throw Error(blockedMessage);
 }
 await loaded(tabId);
 // Let the page rebuild after the check before reading it.
 await sleep(1500);
 return true;
}

// Open the link from the connected Gmail, then go back to the posting.
async function verifyByEmail({tabId,posting,email,since,record}){
 await record('Waiting for the Workday verification email…',true);
 let result;
 for(let attempt=0;attempt<12;attempt++){
  await requireAccess();
  result=await workdayLink({url:posting,email,since});
  if(result.state!=='not_found')break;
  if(attempt<11){await sleep(5000);await record('Waiting for the Workday verification email…',true);}
 }
 if(result.state!=='ready')throw Error(result.message||'No verification email found.');
 const link=workdayActivationLink(posting,result.link);
 if(!link)throw Error('The email link does not belong to this Workday site.');
 if(!(await chrome.tabs.get(tabId)).active)throw Error('Return to the Workday tab first.');
 await record('Opening the verification link…',true);
 await chrome.tabs.update(tabId,{url:link});
 await loaded(tabId);
 // The page confirms the account with a request after it loads.
 await sleep(3000);
 await chrome.tabs.update(tabId,{url:posting});
 await loaded(tabId);
}

// Choice questions and written answers use the same saved answers as other sites.
async function questionAnswers(fields,profile,job,prepare){
 const open=fields.filter(f=>!screeningKey(f.label)&&!(f.selfIdentify&&/^(?:employee id\b|(?:full )?name$|date$)/i.test(f.label))&&!f.section&&!f.value&&!f.unavailable&&!['file','date','checkbox','disabilityChoice'].includes(f.type)).map(f=>({
  id:f.id,label:f.label,type:f.type,multiline:f.multiline,required:f.required,maxLength:f.maxLength,status:'manual',occupied:false,
  freeText:f.type==='text',choiceControl:f.type!=='text'
 }));
 if(!open.length)return {mapping:new Map(),instructions:[]};
 const {mapping,qualifications:fallback}=await matchQuestions(open,profile,job,applicationRequest,{workday:true});
 const remaining=open.filter(f=>!fallback.some(a=>a.id===f.id));
 const request=async(path,payload)=>{
  if(path==='/applications/questions'&&prepare){
   const resumeTaskId=(await prepare()).taskId;
   if(resumeTaskId)payload={...payload,resumeTaskId};
  }
  return applicationRequest(path,payload);
 };
 const {answers}=await answersFor(remaining,profile,job,request,mapping);
 return {mapping,instructions:answers.map(({id,label,key,value})=>({
  id,label,key,instruction:{value,key:key==='compensation'?'annualSalary':key}
 })).concat(fallback)};
}

async function fillLanguage(tabId,profile,scan,progress){
 const prefs=profile.applicationAnswers||{};
 const language=(prefs.language??'English').trim();
 if(!language)return scan;
 const refresh=async()=>{
  await sleep(300);
  const next=await page(tabId,'scan');
  if(next.step!==scan.step)throw Error('Workday changed steps. Check the current page and press Apply again.');
  return next;
 };
 let row=languageRow(scan.fields,language);
 if(!row&&scan.sections.language){
  if(scan.fields.some(f=>languageKey(f)==='language'&&!f.value))return scan;
  await progress();
  if(!await page(tabId,'add','language'))return refresh();
  scan=await refresh();
  row=languageRow(scan.fields,language);
 }
 if(!row)return scan;
 if(!row.value&&!row.unavailable){
  await progress();
  await page(tabId,'fill',row.id,{value:language,key:'language'});
  scan=await refresh();
 }
 for(const key of ['languageFluent','languageRead','languageSpeak','languageWrite']){
  row=languageRow(scan.fields,language);
  if(!row?.value)break;
  const field=scan.fields.find(f=>f.index===row.index&&languageKey(f)===key);
  if(!field||field.value||field.unavailable)continue;
  const checkbox=key==='languageFluent';
  const value=prefs[key]??(checkbox?true:'Fluent');
  if(!value)continue;
  await progress();
  await page(tabId,'fill',field.id,checkbox?{check:true}:{key:'languageLevel',value});
  scan=await refresh();
 }
 return scan;
}

async function fillStep(tabId,profile,job,context,scan,progress,prepare){
 const savedCount=profile.education?.length||0;
 const educationRows=()=>scan.fields.filter(f=>f.section==='education');
 const rowCount=()=>new Set(educationRows().map(f=>f.index)).size;
 while(savedCount>0&&rowCount()>savedCount){
  const count=rowCount(),step=scan.step;
  const snapshot=educationRows().map(f=>[f.id,f.index,f.label,f.value]);
  await progress();
  if(!await page(tabId,'trimEducation',savedCount,snapshot))
   throw Error('Check the extra Education '+count+' row and confirm removal on Workday if prompted. Then press Apply again.');
  scan=await settledForm(()=>page(tabId,'scan'));
  if(scan.step!==step||rowCount()!==count-1)throw Error('Workday changed the education list. Check the rows and press Apply again.');
 }
 const schools=Math.min(savedCount,5);
 const educationCount=()=>Math.max(scan.sections.education.count,new Set(scan.fields.filter(f=>f.section==='education').map(f=>f.index)).size);
 while(scan.sections.education&&educationCount()<schools){
  if(!await page(tabId,'add','education'))break;
  scan=await page(tabId,'scan');
 }
 if(scan.sections.language||scan.fields.some(f=>f.section==='language'))
  scan=await fillLanguage(tabId,profile,scan,progress);
 // Only a fresh application with no restored answers may replace site defaults.
 const useDefaults=context.fresh&&!scan.fields.some(f=>f.value&&!/^(country|country phone code|phone country code|phone device type)$/i.test(f.label));
 const information=/^my information$/i.test(scan.step);
 const done=new Set();
 const apply=async fields=>{
  context.education=educationMatches(scan.fields,profile.education);
  for(const field of fields){
   if(done.has(field.id)||field.unavailable||field.type==='file'||(field.value&&!useDefaults))continue;
   const instruction=field.type==='disabilityChoice'
    ?await disabilityChoice(field,profile,applicationRequest)
    :standardAnswer(field,profile,context);
   if(!instruction||field.value&&(!instruction.replace||field.value===instruction.value))continue;
   if(field.value)instruction.defaultValue=field.value;
   done.add(field.id);
   await progress();
   const result=await page(tabId,'fill',field.id,instruction,information?field:null);
   if(instruction.key==='annualSalary'&&instruction.local&&result==='filled')context.checkCurrency=true;
  }
 };
 // Country decides which address fields exist, so set it first.
 await apply(scan.fields.filter(f=>!f.section&&/^country( ?\/ ?territory)?$/i.test(f.label)));
 await sleep(300);
 scan=await page(tabId,'scan');
 if(information)context.country=scan.fields.find(f=>/^country$/i.test(f.label))?.value;
 await apply(scan.fields);
 scan=await page(tabId,'scan');
 if(scan.fields.some(f=>(information||f.section==='education')&&f.required&&!f.value)){
  // Workday can mount a new set of controls after a selection or account creation.
  const step=scan.step;
  scan=await settledForm(()=>page(tabId,'scan'));
  if(scan.step!==step)throw Error('Workday changed steps. Check the current page and press Apply again.');
  done.clear();
  await apply(scan.fields.filter(f=>(information||f.section==='education')&&!f.value&&f.required));
  scan=await page(tabId,'scan');
 }
 const {mapping,instructions}=await questionAnswers(scan.fields.filter(f=>!done.has(f.id)),profile,job,prepare);
 const verified=[];
 for(const answer of instructions){
  await progress();
  if(await page(tabId,'fill',answer.id,answer.instruction)==='filled'&&answer.label)verified.push(answer);
 }
 await rememberQuestions(mapping,verified);
}

async function fillApplication({tabId,posting,profile,job,record,prepare,fresh=false,checks}){
 const context={fresh,employer:[job?.company,new URL(posting).hostname.split('.')[0]].filter(Boolean)};
 let resumeNote='';
 for(let count=0;count<9;count++){
  await requireAccess();
  if(!workdayRegistrationRoute(posting,(await chrome.tabs.get(tabId)).url))throw Error('The job changed. Return to the application and try again.');
  if(await waitForHumanCheck(tabId,posting,record,checks)){count--;continue;}
  await record('Checking current application fields…',true);
  const readStep=()=>settledForm(async()=>{
   const current=await page(tabId,'scan');
   if(!workdayRegistrationRoute(posting,(await chrome.tabs.get(tabId)).url))throw Error('The job changed. Return to the application and retry.');
   return current;
  });
  let scan=await readStep();
  if(scan.review){
   const currency=context.checkCurrency?' Check the salary currency. Einer used your USD amount without conversion.':'';
   return 'Ready. Review your application, then press Submit.'+currency+resumeNote;
  }
  const step=scan.step||'This step';
  if(scan.resumeId){
   try{
    await record('Preparing your tailored resume…',true);
    const file=await prepare();
    await record('Attaching your resume…',true);
    if(!await page(tabId,'attach',scan.resumeId,{name:file.name,mimeType:file.mimeType,base64:file.base64}))throw Error('Workday did not confirm the upload.');
   }catch(error){
    if(cancelledInputs.has(tabId))throw error;
    resumeNote=' Resume not attached: '+error.message;
   }
   // Upload confirmation can precede the employer's import and form rebuild.
   await sleep(1000);
   scan=await readStep();
   if(scan.review||scan.step!==step&&scan.step)continue;
  }
  if(!job?.description&&scan.fields.some(f=>!f.section&&!f.value&&/\b(experience|education|educational|qualifications?)\b.*\b(require|job description)|required amount of/i.test(f.label))){
   await record('Reading the job requirements…',true);
   job=await recoverPosting(posting,(await chrome.tabs.get(tabId)).windowId).catch(()=>null);
   scan=await readStep();
   if(scan.step!==step)continue;
  }
  await record(`Filling ${step}…`,true);
  await fillStep(tabId,profile,job,context,scan,()=>record(`Filling ${step}…`,true),prepare);
  scan=await page(tabId,'scan');
  if(scan.fields.some(f=>f.section==='work')||scan.sections.work){
   // Re-match after every edit because Workday can rebuild or reorder rows.
   const tried=new Set();
   const limit=scan.fields.filter(f=>f.section==='work'&&f.required&&!f.value).length;
   for(let i=0;i<limit;i++){
    const next=[...requiredWorkAnswers(scan.fields,profile)].find(([id])=>!tried.has(id));
    if(!next)break;
    const [id,instruction]=next;
    tried.add(id);
    const row=scan.fields.find(f=>f.id===id);
    await record(`Completing Work Experience ${row.index+1}: ${row.label}…`,true);
    await page(tabId,'fill',id,instruction);
    scan=await page(tabId,'scan');
   }
   await page(tabId,'formatExperience');
   scan=await readStep();
   if(!scan.fields.some(f=>f.section==='work'&&f.value))
    resumeNote+=' Work history is empty. Check My Experience before submitting.';
  }
  if(/questions|screening/i.test(step)&&scan.fields.some(f=>!f.section&&!f.value&&!f.unavailable)){
   const [frame]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>location.href});
   const report=await fillRemaining({tabId,documentId:frame.documentId,url:frame.result,profile,job,getResumeTask:async()=>(await prepare()).taskId,
    progress:message=>record(message,true),check:async()=>{
     if((await page(tabId,'scan')).step!==step||!workdayRegistrationRoute(posting,(await chrome.tabs.get(tabId)).url))
      throw Error('Workday changed steps. Check the current page.');
    }});
   if(report.summary)resumeNote+=' '+report.summary;
   scan=await readStep();
  }
  const missing=scan.fields.filter(f=>f.required&&(!f.value||f.invalid)).map(f=>f.section==='work'?`Work Experience ${f.index+1} · ${f.label}`:f.section==='education'?`Education ${f.index+1} · ${f.label}`:f.label);
  if(missing.length)return `${step}: fill in ${list(missing)}. Then press Apply again.`+resumeNote;
  const signature=scan.signature;
  await record('Saving '+step+'…',true);
  if(!await page(tabId,'next'))return `${step}: check the page and press Save and Continue.`+resumeNote;
  let moved=false;
  for(let attempt=0;attempt<60&&!moved;attempt++){
   await sleep(500);
   if((await chrome.tabs.get(tabId)).status==='loading')continue;
   // The check can appear instead of the next step.
   if(await waitForHumanCheck(tabId,posting,record,checks)){attempt=0;continue;}
   const now=await page(tabId,'scan');
   if(now.errors.length&&now.signature===signature&&attempt>3)return `${step}: ${list(now.errors)}. Correct it, then press Apply again.`+resumeNote;
   moved=now.signature!==signature&&now.fields.length+(now.review?1:0)>0;
  }
  if(!moved)return `${step} did not advance. Check the page, then press Apply again.`+resumeNote;
  // Keep labels and completion flags only after Workday accepts the step.
  await record('Saved '+step,true,scan);
  // Give the next step a moment to render all of its fields.
  await sleep(1000);
 }
 return 'Continue on Workday.'+resumeNote;
}

async function start({tabId,url,profileId}){
 if(!Number.isInteger(tabId))throw Error('Open a Workday job posting.');
 let key='workday:'+tabId;
 const prior=(await chrome.storage.session.get(key))[key];
 const entry=workdayEntry(url);
 const posting=prior?.expires>Date.now()&&!workdayPosting(url)&&workdayRegistrationRoute(prior.posting,url)?prior.posting:entry;
 if(!posting)throw Error('Open a Workday job posting.');
 if(pending.has(tabId))throw Error('Workday is already opening.');
 pending.add(tabId);
 cancelledInputs.delete(tabId);
 const created=new Set(),checks={left:8};
 const remember=tab=>{if(tab.openerTabId===tabId||tab.openerTabId==null)created.add(tab.id);};
 chrome.tabs.onCreated.addListener(remember);
 const steps=prior?.posting===posting&&prior.profileId===profileId&&prior.expires>Date.now()?prior.steps||[]:[];
 const record=async (status,busy=false,saved)=>{
  if(saved){
   const index=steps.findIndex(entry=>entry.step===saved.step);
   const entry={step:saved.step,questions:saved.checklist};
   if(index<0)steps.push(entry);
   else steps[index]=entry;
  }
  await chrome.storage.session.set({[key]:{posting,profileId,steps,status,busy,expires:Date.now()+(busy?240000:1800000)}});
  return status;
 };
 let pdf;
 try{
  const owner=(await requireAccess()).email;
  const profile=profileId&&(await cachedProfiles()).find(item=>item.id===profileId);
  if(!profile)throw Error('Choose a saved profile first.');
  const email=profile.email?.trim()||'';
  let currentTab=await chrome.tabs.get(tabId);
  if(!currentTab.active||!workdayRegistrationRoute(posting,currentTab.url))throw Error('Return to the application and try again.');
  if(currentTab.status==='complete'&&await waitForHumanCheck(tabId,posting,record,checks))currentTab=await chrome.tabs.get(tabId);
  await record('Checking Downloads…',true);
  if(await findDownload(owner,profile,posting,{tabId,frameIds:[0]}))return await record(alreadyDownloaded);
  const screenNow=currentTab.status==='complete'?await page(tabId,'gate'):'loading';
  if(screenNow==='submitted')return await record('Application submitted.');
  let job=await jobFor(tabId,posting,url);
  if(job&&await findByHeading(profile,job))return await record(alreadyDownloaded);
  const prepare=async()=>{
   if(!job&&workdayEntry(url)&&!workdayPosting(url)){
    await record('Reading the original Workday posting…',true);
    job=await recoverPosting(posting,currentTab.windowId);
    if(job&&await findByHeading(profile,job))throw Error(alreadyDownloaded);
   }
   if(!job)throw Error('Could not read this job. Open Back to Job Posting and press Apply in Einer.');
   if((await requireAccess()).email!==owner)throw Error('The account changed. Press Apply again.');
   if(!pdf){
    const template=await profileTemplate(owner,profile.id) ?? (await resumeRequest()).file;
    const cacheKey=await workdayResumeKey(owner,profile,job,template);
    const id=(await chrome.storage.local.get(cacheKey))[cacheKey];
    if(id){
     const cached=await localResume(owner,id).catch(()=>null);
     if(cached?.cacheKey===cacheKey&&cached.id===id&&cached.jobUrl===job.url&&sameWorkdayJob(posting,job.url)){
      try{pdf=checkTailoredFile(cached,profile);}catch{/* Regenerate a damaged copy. */}
     }
    }
    if(pdf)await record('Using your saved résumé for this job…',true);
    else{
     await record('Preparing your tailored résumé before applying…',true);
     pdf=await tailoredFile(startResume(job,profile),profile,job,message=>record(message,true),owner,cacheKey);
    }
   }
   const tab=await chrome.tabs.get(tabId);
   if(!workdayRegistrationRoute(posting,tab.url)||cancelledInputs.has(tabId))throw Error('Return to the same Workday job and press Apply again.');
   if((await requireAccess()).email!==owner||JSON.stringify((await cachedProfiles()).find(item=>item.id===profileId))!==JSON.stringify(profile))
    throw Error('Your profile changed. Press Apply again.');
   return pdf;
  };
  if(screenNow==='application')return await record(await fillApplication({tabId,posting,profile,job,record,prepare,checks}));
  let account=await workdayAccount(posting,email);
  const password=account?.password||newPassword();
  let uploaded=false,continued=false,uploadStatus='';
  let phase=workdayPosting(url)?'initial':'autofill',deadline=Date.now()+20000;
  let lastPage=url,signedIn=false,signedAt=0,verified=false,submitted=false,screen='';
  await record(labels[phase],true);
  while(Date.now()<deadline){
   let tab=await chrome.tabs.get(tabId);
   if(!tab.active&&['opened','autofill'].includes(phase)){
    // Follow only a new active tab created by this click for the same posting.
    const [child]=await chrome.tabs.query({windowId:currentTab.windowId,active:true});
    if(child&&created.has(child.id)&&!pending.has(child.id)){
     if(child.status==='loading'&&(!child.url||child.url==='about:blank')){await sleep(200);continue;}
     if(sameWorkdayJob(posting,child.url)&&/\/apply(?:\/|$)/i.test(new URL(child.url).pathname)){
      await record('Continuing in the Workday application tab.');
      await stopBrowserInput(tabId);
      pending.delete(tabId);
      tabId=child.id;tab=child;key='workday:'+tabId;pending.add(tabId);
      await chrome.storage.session.set({['fill-profile:'+tabId]:profileId});
      await record('Checking the Workday application…',true);
     }
    }
   }
   if(!tab.active||!workdayRegistrationRoute(posting,tab.url))
    throw Error('The job changed. Return to the posting and try again.');
   if(tab.status!=='loading'){
    if(lastPage!==tab.url){
     lastPage=tab.url;
     const destination=workdayEntry(tab.url);
     if(job&&destination&&destination!==posting&&sameWorkdayJob(posting,destination))
      await chrome.storage.local.set({['workday-job:'+destination]:job});
     if(!workdayPosting(tab.url)&&['initial','opened'].includes(phase))phase='autofill';
    }
    let action;
    if(await waitForHumanCheck(tabId,posting,record,checks)){deadline=Date.now()+20000;continue;}
    try{
     screen=await page(tabId,'gate');
     if(screen==='mounting'){await sleep(250);continue;}
     if(screen==='submitted')return await record('Application submitted.');
     if(screen==='application')return await record(await fillApplication({tabId,posting,profile,job,record,prepare,checks,fresh:!prior&&!!workdayPosting(url)}));
     if(screen==='import'){
      const state=await page(tabId,'importStatus');
      if(state&&!state.key&&!continued){
       const message=state.attached?'Résumé detected. Waiting for Continue…':state.busy||state.selected?'Waiting for Workday to confirm the PDF…':
        state.files===0?'Waiting for the résumé file input…':state.files>1?'Multiple upload fields detected. Select the résumé manually.':'Waiting for the résumé field to unlock…';
       if(message!==uploadStatus){uploadStatus=message;await record(message,true);}
      }
      if(state?.key&&!uploaded){
       const file=await prepare();
       await record('Uploading résumé for Workday autofill…',true);
       uploaded=await page(tabId,'importResume',state.key,{name:file.name,mimeType:file.mimeType,base64:file.base64});
       if(!uploaded&&await page(tabId,'gate')!=='import'){await sleep(250);continue;}
       if(!uploaded)return await record('The upload field changed. Check Workday and press Apply again.');
       deadline=Date.now()+60000;
      }else if(state?.ready&&!continued){
       await record('Importing résumé into Workday…',true);
       continued=await page(tabId,'continueImport');
       if(continued)deadline=Date.now()+45000;
      }
      await sleep(350);
      continue;
     }
     // Workday asks for verification in words, or only by refusing the sign-in.
     if(screen==='verify'||screen==='signin'&&signedIn&&!verified&&Date.now()-signedAt>8000){
      const manual='Open the verification link Workday emailed you, then return to the job posting and press Apply again.';
      if(verified||!account?.submitted)return await record(manual);
      try{await verifyByEmail({tabId,posting,email,since:(account.created||Date.now()-3600000)/1000,record});}
      catch(error){return await record(`${error.message} ${manual}`);}
      verified=true;signedIn=false;submitted=false;phase='initial';lastPage=posting;deadline=Date.now()+20000;
      continue;
     }
     if(screen==='exists')return await record('This email already has an account here. Sign in on Workday, then press Apply again.');
     if(screen==='signin'&&account?.submitted){
      if(!signedIn){
       await record('Signing in to Workday…',true);
       signedIn=await page(tabId,'signIn',email,account.password);
       if(!signedIn)return await record('Sign in on Workday, then press Apply again.');
       signedAt=Date.now();phase='initial';submitted=false;deadline=Date.now()+20000;
      }
     }else if(!submitted){
      const [response]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:chooseWorkdayAction,args:[tab.url,phase]});
      action=response?.result;
     }
    }catch(error){
     const current=await chrome.tabs.get(tabId);
     if(current.status!=='loading'&&current.url===tab.url)throw error;
    }
    if(action==='opened'||action==='autofill'){
     await prepare();
     const live=await chrome.tabs.get(tabId);
     if(!live.active||live.url!==tab.url)throw Error('The page changed. Return to the posting and retry.');
     if(action==='opened'&&JSON.stringify(await jobFor(tabId,posting,tab.url))!==JSON.stringify(job))
      throw Error('The posting changed. Press Apply again.');
     await record(action==='opened'?'Résumé ready. Opening Workday…':'Selecting Autofill with Resume…',true);
    }
    // A click may navigate before it reports back; the next screen tells.
    if(action==='opened'||action==='autofill')created.clear();
    if(['opened','autofill','email','creating'].includes(action))await page(tabId,'tap').catch(error=>{if(cancelledInputs.has(tabId))throw error;});
    if(action==='privacy')return await record('Review the privacy notice on Workday. When the fields unlock, press Apply again.');
    if(action==='register'){
     if(!email)return await record('Add an email address to this profile, then press Apply again.');
     await record('Filling the Workday account fields…',true);
     account={password,submitted:false};
     await saveWorkdayAccount(posting,email,account);
     if(!await page(tabId,'register',email,password))return await record('Check your email and password fields on Workday.');
     for(const box of await page(tabId,'boxes'))
      if(!box.checked&&requiredAgreement(box.label))await page(tabId,'tap',`[data-einer-box="${box.id}"]`);
     await sleep(200);
     // With nothing accepted, an unmarked box may still be a required agreement.
     const after=await page(tabId,'boxes');
     const accepted=after.some(box=>box.checked&&(box.required||requiredAgreement(box.label)||/privacy (?:policy|notice)/i.test(box.label)));
     if(after.some(box=>!box.checked&&(box.required||requiredAgreement(box.label)||!accepted)))
      return await record('Email and password filled. Tick the remaining box on Workday, press Create Account, then press Apply again.');
     await record('Creating your Workday account…',true);
     // Recorded before the click: the page may navigate as soon as it lands.
     account={password,submitted:true,created:Date.now()};
     await saveWorkdayAccount(posting,email,account);
     if(!await page(tabId,'press','create account')){
      await saveWorkdayAccount(posting,email,{password,submitted:false});
      return await record('Press Create Account on Workday, then press Apply again.');
     }
     submitted=true;deadline=Date.now()+30000;
    }
    if(action==='review')return await record('Check your email and password fields on Workday.');
    // A bare applicationForm often renders before either destination.
    if(action==='continue'&&!['opened','autofill','creating','email'].includes(phase))
     return await record('Continue on Workday.');
    if(action==='changed'&&(await chrome.tabs.get(tabId)).url===tab.url)
     throw Error('Return to the Workday job and try again.');
    if(['opened','autofill','email','creating'].includes(action)){
     phase=action;
     deadline=Date.now()+20000;
     await record(labels[phase],true);
    }
   }
   await sleep(250);
  }
  if(screen==='import')return await record(continued?'Workday did not advance. Check Continue on the page.':(uploadStatus||'Workday did not confirm the upload.')+' Check the file and press Apply again.');
  if(submitted){
   // Still on the registration form: Workday did not accept it.
   if(screen==='register')await saveWorkdayAccount(posting,email,{password,submitted:false});
   return await record('Check Workday for a message about your new account, then press Apply again.');
  }
  if(signedIn)return await record('Sign-in did not go through. Verify your email if Workday asked, then press Apply again.');
  if(phase==='autofill')return await record('Waiting for the résumé upload or account form timed out. Check Workday and press Apply again.');
  if(['email','creating'].includes(phase))return await record('Continue registration on Workday.');
  throw Error(phase==='opened'?'Autofill with Resume is unavailable. Choose how to continue on Workday.':'Could not find Apply. Check the Workday page.');
 }catch(error){
  await record(error.message||'Check the Workday page.');
  throw error;
 }finally{chrome.tabs.onCreated.removeListener(remember);await stopBrowserInput(tabId);pending.delete(tabId);}
}
// The Submit button in Einer. Nothing else sends an application.
async function submit({tabId,url}){
 if(!Number.isInteger(tabId))throw Error('Open the Workday application.');
 if(pending.has(tabId))throw Error('Wait for Einer to finish filling.');
 pending.add(tabId);
 cancelledInputs.delete(tabId);
 const key='workday:'+tabId;
 let posting,progress={};
 const record=async (status,busy=false)=>{
  await chrome.storage.session.set({[key]:{...progress,posting,status,busy,expires:Date.now()+(busy?60000:1800000)}});
  return status;
 };
 try{
  await requireAccess();
  const prior=(await chrome.storage.session.get(key))[key];
  posting=workdayEntry(url)||prior?.posting;
  if(prior?.posting===posting&&prior.expires>Date.now())progress={profileId:prior.profileId,steps:prior.steps};
  const tab=await chrome.tabs.get(tabId);
  if(!tab.active||tab.url!==url||!workdayRegistrationRoute(posting,url))throw Error('Return to the Workday application and try again.');
  if(!await page(tabId,'ready'))throw Error('Open the Review step before submitting.');
  await record('Submitting your application…',true);
  const result=await page(tabId,'submit').catch(()=>undefined);
  if(result===null)return await record('Open the Review step before submitting.');
  if(result?.confirmed)return await record('Application submitted.');
  return await record(result?.errors.length?`Workday did not accept it: ${list(result.errors)}`:'Pressed Submit. Check Workday for confirmation.');
 }catch(error){
  if(posting)await record(error.message||'Check the Workday page.');
  throw error;
 }finally{await stopBrowserInput(tabId);pending.delete(tabId);}
}

chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(sender.url===chrome.runtime.getURL('popup.html')&&message?.type==='einer-workday-status'){
  reply({running:pending.has(message.tabId)});
  return;
 }
 if(sender.url===chrome.runtime.getURL('popup.html')&&message?.type==='einer-workday-submit'){
  submit(message).then(status=>reply({status}),error=>reply({error:error.message}));return true;
 }
 if(sender.url!==chrome.runtime.getURL('popup.html')||message?.type!=='einer-workday-apply')return;
 start(message).then(status=>reply({status}),error=>reply({error:error.message}));return true;
});
