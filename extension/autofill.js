import {ashbyEmbed} from './hosted-navigation.js';
import {chooseApplication,checkEmbedding,readParent,greenhouseFrame} from './embedded.js';
import {alreadyDownloaded,findDownload,findByHeading} from './resume-downloads.js';
import {generateResume} from './manual-resume.js';
import {letterTask} from './letter.js';
import {fillRemaining} from './form-assistant.js';
import {workdayEntry,workdayRegistrationRoute} from './workday.js';
import {listProfiles} from './store.js';
import {requireAccess,tailoringRequest} from './backend.js';

import {profileKind,fieldValue,buildValues} from './field-values.js';
export {fieldValue};

export function fieldLabel(label,required=false) {
  const title=document.createElement('span');
  title.className='form-field-name';
  title.textContent=label.replace(/(?:\s*\*+|\s*\(required\))+$/i,'').trim();
  if(required || /\*$/.test(label)){
    const mark=document.createElement('span');
    mark.className='required-mark';
    mark.textContent=' *';
    mark.setAttribute('role','img');
    mark.setAttribute('aria-label','Required');
    title.append(mark);
  }
  return title;
}

export function setupAutofill({getTabId,hasAccess,getAttachedProfile,onRender=()=>{},onScan=()=>{},onApply=()=>{}}) {
  const $ = id => document.getElementById(id);
  let greenhouse=null,ashbyFrame='',childForm=null,hasPicker=false,customDocument='',customFields=[],customStatus='',workdayStatus='',workday=false,workdayBusy=false,workdayReady=false;
  let generation=0, profiles=[], snapshots=[], currentUrl='', scanning=false, filling=false, loaded=false;
  let permissions=[], signature='', submitting=false;
  const selected=() => profiles.find(p=>p.id===$('fill-profile').value);
  let checklist=[];
  const answers=new Map();
  const scriptNote='Video script only. Record your demo and paste its link on the page.';
  let answering=false,resumeTaskId;
  const clearAnswers=()=>{answers.clear();resumeTaskId=undefined;};
  const answerKey=field=>JSON.stringify([getTabId(),selected()?.id,currentUrl,field.snapshot?.documentId||field.documentId||customDocument,field.id,field.label]);
  async function answerOne(field,custom){
    if(filling||submitting||workdayBusy||scanning||!selected()||!hasAccess())return;
    const key=answerKey(field),tabId=getTabId(),version=generation,profile=selected(),top=currentUrl;
    const documentId=field.snapshot?.documentId||field.documentId||customDocument;
    const child=custom&&childForm?.documentId===documentId?childForm:
      greenhouse&&field.snapshot?.result.url===greenhouse.url?greenhouse:null;
    const url=field.snapshot?.result.url||child?.url||top;
    let job;
    const current=()=>version===generation&&hasAccess()&&getTabId()===tabId&&currentUrl===top&&selected()?.id===profile.id;
    const check=async()=>{
      const tab=await chrome.tabs.get(tabId);
      if(child)await checkEmbedding(tabId,child,job);
      if(!current()||!tab.active||tab.url!==top)throw Error('Application changed. Scan again.');
    };
    answering=true;filling=true;$('fill-profile').disabled=true;
    answers.set(key,{busy:true});render(true);
    try{
      await requireAccess();
      if(child?.greenhouse)job=await readParent(tabId,child).catch(()=>null);
      else if(child)job=await readParent(tabId,child);
      const result=await fillRemaining({tabId,url,documentId,profile,custom,job,parentJob:!!child&&!!job,single:field.retry,check,progress:()=>{},
        getResumeTask:()=>custom?resumeTaskId:undefined});
      await check();
      const error=result.script?scriptNote:result.confirmed?'':result.draft?'The page did not accept this answer. Review it below.':
        result.failed?'Could not reach Astra. Try again.':'No verified answer available. Complete this field on the page.';
      if(custom&&result.retryId)field.retry.id=result.retryId;
      answers.set(key,{text:result.draft,confirmed:result.confirmed,error});
      if(custom&&result.confirmed){
        field.status='filled';
        customStatus=customFields.some(f=>f.required&&f.status==='failed')?'Review the remaining required fields.':'Review the form before submitting.';
        $('form-status').textContent=customStatus;
      }
    }catch(error){
      if(current())answers.set(key,{error:error.message||'Could not fill this field.'});
    }finally{
      answering=false;filling=false;$('fill-profile').disabled=false;
      if(current()){
        if(custom)render(true);
        else {signature='';await scan();}
      }
      updateButton();
    }
  }
  function resetResume(){
    $('manual-posting').hidden=true;
    $('job-description').value='';
    $('resume-status').textContent='';
  }
  $('cancel-posting').onclick=resetResume;
  function reset() {
    resetResume();$('generate-resume').disabled=true;
    greenhouse=null;ashbyFrame='';childForm=null;clearAnswers();hasPicker=false;customFields=[];customStatus='';checklist=[];
    $('submit-application').disabled=true;$('submit-status').textContent='';
    workday=false;workdayBusy=false;workdayReady=false;workdayStatus='';generation++; profiles=[]; snapshots=[]; currentUrl=''; signature=''; loaded=false; permissions=[];
    $('fill-profile').replaceChildren(); $('form-fields').replaceChildren(); $('apply').disabled=true;
    $('enable-form').hidden=true; $('form-status').textContent='';
  }
  function rows() { return snapshots.flatMap(s=>s.result.fields.map(field=>({...field, snapshot:s, key:s.documentId+':'+s.result.documentKey+':'+field.id}))); }
  function render(force=false) {
    const custom=!workday&&!snapshots.length&&customFields.length>0;
    const fields=workday?checklist:custom?customFields:rows(), profile=selected();
    const next=workday?JSON.stringify(['workday',checklist]):JSON.stringify([profile,fields.map(f=>[f.key,f.label,f.required,f.missing,f.automatic,f.status,f.owner,f.filledValue,f.message])]);
    if (!force && signature===next) return;
    signature=next;
    $('form-fields').replaceChildren(...fields.map(field=>{
      const fromProfile=!custom&&!workday&&!field.kind&&Boolean(profileKind(field));
      const useSaved=fromProfile&&profileKind(field)!=='compensation';
      let value='';
      if(!workday&&!custom)value=!useSaved&&field.question&&profile?.id===field.owner?field.filledValue:fieldValue(profile,field,field.snapshot?.result.fields).value;
      const card=document.createElement('div');card.className='form-field';
      const heading=document.createElement('div');heading.className='form-field-heading';
      const title=fieldLabel(field.label,field.required);
      const status=document.createElement('span');status.className='field-state';
      const key=answerKey(field);
      if(!custom&&answers.get(key)?.confirmed&&(workday?!field.complete:!field.occupied||field.missing))answers.delete(key);
      const response=answers.get(key)||(field.script&&{text:field.script,error:scriptNote});
      const success=response?.confirmed||(custom?field.status==='filled':workday?field.complete:field.status==='filled' && field.owner===profile?.id && value===field.filledValue);
      if(success)status.textContent='✓';
      else if(custom)status.textContent=field.status==='existing'?'Existing':field.status==='pending'?'Pending':'Needs review';
      else if(!workday)status.textContent=field.status==='failed'?'Needs review':field.status==='existing'?'Existing':field.status==='unavailable'?'Unavailable':!field.automatic&&!fromProfile?'Manual':!value?'Missing':'Pending';
      if(field.missing&&!success)status.textContent=field.snapshot.result.workable?'Needs review':field.snapshot.result.ashby&&!field.automatic&&!fromProfile?'Review':'';
      if(workday&&!success)status.setAttribute('aria-label','Unanswered or invalid');
      if(success&&(!field.missing||response?.confirmed)){status.classList.add('success');status.setAttribute('role','img');status.setAttribute('aria-label','Filled successfully');status.title='Filled and verified in the page';}
      heading.append(title,status);card.append(heading);
      if(field.retry&&!success&&!field.occupied&&field.status!=='unavailable'&&profile&&
         !/captcha|one.time code|verification code|password|signature/i.test(field.label)){
        const button=document.createElement('button');
        button.type='button';button.className='answer-one';
        button.textContent=response?.busy?'…':'✦ AI';
        button.title='Generate and fill this answer';
        button.setAttribute('aria-label',button.title+' — '+field.label);
        button.onclick=()=>answerOne(field,custom);
        heading.append(button);
      }
      if(response){
        const output=document.createElement('div');
        output.className='question-answer';output.setAttribute('role','status');
        output.textContent=response.busy?'Preparing answer…':response.text||'';
        if(response.error){
          const note=document.createElement('small');note.textContent=response.error;output.append(note);
        }
        card.append(output);
      }
      if(!response&&(value||field.automatic||fromProfile)){
        const text=document.createElement('p');text.className='field-value';text.textContent=value||(field.kind==='workSample'?'Add a GitHub or portfolio URL in Profile.':'Not set in Profile');card.append(text);
      }
      if(workday&&field.duplicate&&!workdayReady){
        const item=field.duplicate, note=document.createElement('small');
        note.textContent=`Possible duplicate of Education ${item.first+1} · ${item.name}. Check both entries before removing this row.`;
        card.append(note);
        if(item.removable){
          const remove=document.createElement('button');
          remove.type='button';remove.className='remove-duplicate';
          remove.textContent=`Remove duplicate Education ${item.index+1}`;
          const tabId=getTabId(),url=currentUrl;
          remove.onclick=async()=>{
            if(filling||workdayBusy||!hasAccess()||tabId!==getTabId()||url!==currentUrl)return;
            remove.disabled=true;
            try{
              await requireAccess();
              const [reply]=await chrome.scripting.executeScript({target:{tabId,documentIds:[field.documentId]},
                func:(expected,url)=>location.href===url&&globalThis.einerWorkdayForm?.removeDuplicate(expected),args:[item,url]});
              if(!reply?.result)throw Error();
              note.textContent='Confirm on Workday if asked, then press Apply to continue.';
            }catch{note.textContent='The row changed. Check Education on Workday.';}
            await scan();
          };
          card.append(remove);
        }
      }
      if(!response&&field.message){const note=document.createElement('small');note.textContent=field.message;card.append(note);}
      return card;
    }));
    updateButton();onRender(currentUrl);
  }
  function updateButton(){
    for(const button of $('form-fields').querySelectorAll('.remove-duplicate,.answer-one'))button.disabled=workdayBusy||filling||submitting||scanning||!hasAccess();
    $('job-description').readOnly=filling;
    $('cancel-posting').disabled=filling;
    $('generate-resume').disabled=workdayBusy||filling||scanning||submitting||!hasAccess()||!selected()||!currentUrl.startsWith('https://');
    $('apply').disabled=workdayBusy||filling||scanning||submitting||!hasAccess();
    // Workday offers Submit only on its Review step.
    $('submit-application').hidden=workday?!workdayReady:!snapshots.length||!!(snapshots[0]?.result.ashby||snapshots[0]?.result.jazz||snapshots[0]?.result.zoho||snapshots[0]?.result.workable);
    $('submit-application').disabled=$('submit-application').hidden||filling||submitting||!hasAccess()||(workday?workdayBusy:snapshots.length!==1);
  }
  async function workdayPage(tabId){
    try{
      const target={tabId,frameIds:[0]};
      await chrome.scripting.executeScript({target,files:['resume-controls.js','form-controls.js','application-options.js','workday-form.js']});
      const [result]=await chrome.scripting.executeScript({target,func:()=>{
        const form=globalThis.einerWorkdayForm;
        const ready=form.ready();
        // Only inspect application steps. Keep account fields and answers out of the UI.
        const screen=form.gate();
        const questions=screen==='application'&&!ready?form.scan(globalThis.einerControls.targets()).checklist:[];
        return {ready,questions,screen};
      }});
      return {...result?.result,documentId:result?.documentId};
    }catch{return null;}
  }
  async function scan({reloadProfiles=false}={}) {
    if(answering||!hasAccess()||!Number.isInteger(getTabId())||scanning||(filling&&!workday))return;
    scanning=true;updateButton();const version=generation;
    try {
      const tab=await chrome.tabs.get(getTabId());
      if(!/^https?:\/\//i.test(tab.url||''))throw new Error('Open a Greenhouse, Ashby, Workable, Zoho Recruit or ApplyToJob application form to see its fields.');
      if(reloadProfiles||!loaded){
        const prior=$('fill-profile').value, previous=JSON.stringify(selected());
        const found=await listProfiles();
        if(version!==generation||!hasAccess())return;
        profiles=found;loaded=true;
        const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose a profile';
        $('fill-profile').replaceChildren(placeholder,...profiles.map(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=p.name||p.linkedin?.fullName||p.title;return option;}));
        const saved=(await chrome.storage.session.get('fill-profile:'+getTabId()))['fill-profile:'+getTabId()];
        const choice=[prior,saved,getAttachedProfile(),profiles.length===1?profiles[0].id:''].find(id=>profiles.some(p=>p.id===id));
        $('fill-profile').value=choice||'';
        if(choice!==prior||previous!==JSON.stringify(selected())){signature='';resetResume();}
      }
      if(version!==generation||!hasAccess())return;
      if(currentUrl!==tab.url){greenhouse=null;ashbyFrame='';childForm=null;resetResume();clearAnswers();customFields=[];customStatus='';currentUrl=tab.url;signature='';snapshots=[];workdayStatus='';}
      const keyName='workday:'+tab.id;
      const savedState=tab.url.includes('.myworkdayjobs.com/')?(await chrome.storage.session.get(keyName))[keyName]:null;
      if(version!==generation||!hasAccess())return;
      const state=savedState?.expires>Date.now()&&workdayRegistrationRoute(savedState.posting,tab.url)?savedState:null;
      workday=!!(workdayEntry(currentUrl)||state);
      workdayBusy=!!state?.busy;
      if(workdayBusy){
        const live=await chrome.runtime.sendMessage({type:'einer-workday-status',tabId:tab.id});
        if(version!==generation||!hasAccess())return;
        workdayBusy=!!live?.running;
      }
      if(workday){
        childForm=null;
        $('enable-form').hidden=true;
        $('form-status').textContent=state?.busy&&!workdayBusy?'Interrupted. Press Apply to check the page and continue.':state?.status||workdayStatus||'Apply prepares your résumé, selects Autofill with Resume and stops at Review.';
        $('submit-status').textContent='';
        const page=await workdayPage(tab.id);
        if(version!==generation||!hasAccess())return;
        if(page?.screen==='import'&&!state&&!workdayStatus)$('form-status').textContent='Press Apply to attach the résumé for this position and continue.';
        workdayReady=!workdayBusy&&!!page?.ready;
        const saved=state?.profileId===selected()?.id?state?.steps||[]:[];
        const questions=page?.ready||state?.status==='Application submitted.'?
          saved.flatMap(entry=>entry.questions):page?.questions||[];
        checklist=questions.map(item=>({...item,required:true,documentId:page?.documentId}));
        onScan([]);render();return;
      }
      checklist=[];workdayReady=false;
      // Chromium injects into accessible frames only; unrelated third-party frames are not granted access.
      await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:['resume-controls.js','form-controls.js','ashby-form.js','zoho-form.js','workable-form.js','application-options.js','greenhouse-form.js','verification-form.js']});
      const watching=customFields.filter(f=>answers.get(answerKey(f))?.confirmed).map(f=>f.retry?.id||f.id);
      const results=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},args:[watching],func:watching=>{
        const form=globalThis.einerGreenhouse, result=form?.scan();
        if(result?.supported&&result.fields.length){
          const targets=globalThis.einerControls.targets();
          for(const f of result.fields){
            if(!f.occupied)f.retry=targets.get(form.elementFor(f.id));
          }
        }
        const checked=watching.length?globalThis.einerControls.scan(true,true)
          ?.filter(f=>watching.includes(f.id)).map(({id,occupied,valid,matches})=>({id,occupied,valid,matches})):undefined;
        const directChild=window!==top&&parent===top;
        const controls=globalThis.einerControls;
        const applicationFrames=window===top&&!result?.supported?controls.applicationFrames():[];
        const inspect=directChild||applicationFrames.length;
        const inventory=inspect?controls.scan(true,true):null;
        const hasPicker=(window===top||directChild)&&!!controls.resumeScan().fields.length;
        return {...result,checked,hasPicker,directChild,applicationFrames,
          applicationControls:!!inventory&&(hasPicker||inventory.some(f=>/^(?:first name|last name|full name|e-?mail|phone)$/i.test(f.label)))};
      }});
      if(version!==generation||!hasAccess()||(await chrome.tabs.get(tab.id)).url!==currentUrl)return;
      // Ignore hidden application iframes, even though their own document has layout boxes.
      const key=url=>{const parsed=new URL(url);parsed.hash='';return parsed.href;};
      const topResult=results.find(s=>s.frameId===0);
      const candidate=topResult?.result?.applicationControls?null:chooseApplication(results);
      if(customDocument&&customDocument!==(candidate?.documentId||topResult?.documentId)){
        clearAnswers();customFields=[];customStatus='';customDocument='';
      }
      const checked=results.find(s=>s.documentId===customDocument)?.result.checked;
      for(const id of watching){
        const field=customFields.find(f=>(f.retry?.id||f.id)===id),live=checked?.find(f=>f.id===id);
        if(!field||live?.valid&&live.matches)continue;
        answers.delete(answerKey(field));
        field.status=live?.valid?'existing':'failed';
        if(live?.occupied)delete field.retry;
        customStatus='The page changed. Review your answers.';
      }
      hasPicker=topResult?.result?.hasPicker;
      const reachable=new Set(results.filter(s=>s.frameId===0));
      let changed=true;
      while(changed){changed=false;for(const parent of reachable)for(const child of results){
        if(!reachable.has(child)&&child.result?.url&&(parent.result?.children||[]).some(url=>key(url)===key(child.result.url))){reachable.add(child);changed=true;}
      }}
      ashbyFrame=topResult?.result?.supported||topResult?.result?.applicationControls?'':ashbyEmbed(currentUrl,topResult?.result?.children);
      snapshots=[...reachable].filter(s=>s.result?.supported&&(s.result.fields.length||
        s.result.applicationUrl&&(s.frameId===0||s.result.directChild&&s.result.url===ashbyFrame)));
      greenhouse=snapshots.length===1?greenhouseFrame(topResult,snapshots[0]):null;
      const embedded=[...reachable].flatMap(s=>s.result?.frames||[]);
      permissions=[...new Set(embedded.map(url=>new URL(url).origin+'/*'))];
      if(ashbyFrame&&!snapshots.length)permissions=['https://jobs.ashbyhq.com/*'];
      childForm=!snapshots.length&&!permissions.length?candidate:null;
      if(childForm?.documentId)hasPicker=childForm.hasPicker;
      if(childForm?.origin&&!childForm.documentId)permissions=[childForm.origin+'/*'];
      const permitted=permissions.length?await chrome.permissions.contains({origins:permissions}):true;
      if(version!==generation||!hasAccess())return;
      $('enable-form').hidden=!permissions.length||permitted;
      $('enable-form').textContent=ashbyFrame?'Allow Ashby':childForm?.origin?'Allow '+new URL(childForm.origin).hostname:'Enable embedded Greenhouse form';
      $('form-status').textContent=snapshots[0]?.result.applicationUrl?'Apply opens the application and fills it for review.':rows().length ? (profiles.length?'':'Add a profile to fill fields.') : embedded.length&&!permitted?'Allow access to the embedded Greenhouse form.':customStatus||'On a company application form, Apply fills saved answers and checks remaining professional questions with AI. Review and submit on the site.';
      if(ashbyFrame&&!snapshots.length)$('form-status').textContent=permitted?
        'Waiting for the embedded Ashby job. If it stays blank, open the posting on Ashby.':'Apply needs access to jobs.ashbyhq.com to open this application.';
      if(ashbyFrame&&snapshots[0]?.result.applicationUrl)$('form-status').textContent='Apply opens this job on Ashby and fills it for review.';
      if(childForm){
        $('form-status').textContent=childForm.error||(!permitted?'Allow access to the embedded application to fill it.':
          !childForm.documentId?'Waiting for the application to load…':customStatus||'Apply fills the embedded form on '+new URL(childForm.url).hostname+'.');
      }
      const lastInput=(await chrome.storage.session.get('input-result:'+tab.id))['input-result:'+tab.id];
      if(version===generation&&hasAccess()&&lastInput&&snapshots.some(snapshot=>snapshot.documentId===lastInput.documentId))$('form-status').textContent=lastInput.status==='complete'||lastInput.message?.startsWith('Filled available fields.')?'':lastInput.message;
      const tailored=(await chrome.storage.session.get('tailor-result:'+tab.id))['tailor-result:'+tab.id];
      if(version===generation&&hasAccess()&&tailored&&snapshots.some(snapshot=>snapshot.documentId===tailored.documentId&&snapshot.result.url===tailored.url))$('form-status').textContent=tailored.message;
      const submitKey='submit-result:'+tab.id;
      const progress=(await chrome.storage.session.get(submitKey))[submitKey];
      if(version!==generation||!hasAccess())return;
      if(!submitting)$('submit-status').textContent=snapshots.some(s=>s.documentId===progress?.documentId&&s.result.url===progress.url)?progress.message:'';
      onScan([...reachable]);render();
    } catch(error){if(version===generation){snapshots=[];render();$('form-status').textContent=error.message||'Could not read this form. Reload the page and scan again.';}}
    finally{scanning=false;updateButton();}
  }
  $('generate-resume').onclick=async()=>{
    if($('generate-resume').disabled||!selected())return;
    const profile=selected(),tabId=getTabId(),url=currentUrl,version=generation;
    const current=()=>version===generation&&hasAccess()&&getTabId()===tabId&&selected()?.id===profile.id&&currentUrl===url;
    const pastedText=$('manual-posting').hidden?undefined:$('job-description').value;
    const progress=message=>{if(current())$('resume-status').textContent=message;};
    filling=true;updateButton();$('fill-profile').disabled=true;
    try{
      const allowed=await chrome.permissions.request({permissions:['downloads']});
      if(!allowed)throw Error('Allow downloads to save your résumé.');
      progress('Checking Downloads…');
      const {filename,existing,downloadDocx,needsDescription}=await generateResume({tabId,url,profile,current,progress,pastedText});
      if(!current())return;
      if(needsDescription){
        progress('');
        $('manual-posting').hidden=false;
        $('job-description').focus();
        $('manual-posting').scrollIntoView({block:'nearest'});
        return;
      }
      resetResume();
      progress(existing?alreadyDownloaded:'Downloaded '+filename);
      if(current()&&downloadDocx){
        const button=document.createElement('button');
        button.id='download-docx';
        button.type='button';
        button.textContent='Download DOCX';
        button.onclick=async()=>{
          if(!current()||button.disabled)return;
          button.disabled=true;
          button.textContent='Downloading…';
          try{
            await downloadDocx();
            button.textContent='DOCX saved';
          }catch(error){
            button.textContent='Retry DOCX';
            button.disabled=false;
            if(current()&&button.isConnected)$('resume-status').replaceChildren('PDF saved. '+error.message,button);
          }
        };
        $('resume-status').append(button);
      }
    }catch(error){progress(error.message||'Could not generate the résumé. Try again.');}
    finally{filling=false;$('fill-profile').disabled=false;updateButton();}
  };
  $('fill-profile').onchange=()=>{
    resetResume();
    clearAnswers();customFields=[];customStatus='';
    generation++;
    signature='';
    if(workday)checklist=[];
    render(true);
    if(workday)void scan();
    chrome.storage.session.set({['fill-profile:'+getTabId()]:$('fill-profile').value}).catch(()=>{});
  };
  $('enable-form').onclick=async()=>{
    try {if(permissions.length&&await chrome.permissions.request({origins:permissions}))await scan();}
    catch{$('form-status').textContent='Could not access the embedded form. Open it directly on Greenhouse.';}
  };
  async function submitWorkday(){
    const version=generation;
    onApply();submitting=true;updateButton();
    $('form-status').textContent='Submitting your application…';
    try{
      const reply=await chrome.runtime.sendMessage({type:'einer-workday-submit',tabId:getTabId(),url:currentUrl});
      if(version===generation)workdayStatus=reply?.status||reply?.error||'Check Workday for confirmation.';
    }catch{
      if(version===generation)workdayStatus='Check Workday for confirmation.';
    }finally{
      submitting=false;
      if(version===generation&&hasAccess()){workdayReady=false;$('form-status').textContent=workdayStatus;}
      updateButton();
    }
  }
  $('submit-application').onclick=async()=>{
    if($('submit-application').disabled||!hasAccess())return;
    if(workday)return submitWorkday();
    if(snapshots.length!==1)return;
    const snapshot=snapshots[0],tabId=getTabId(),version=generation;
    const target={documentId:snapshot.documentId,url:snapshot.result.url,documentKey:snapshot.result.documentKey};
    submitting=true;updateButton();onApply();
    $('submit-status').textContent='Checking required fields…';
    try{
      const reply=await chrome.runtime.sendMessage({type:'einer-submit',tabId,topUrl:currentUrl,target});
      if(version===generation&&hasAccess())$('submit-status').textContent=reply?.result?.message||reply?.error||'Check Greenhouse for confirmation.';
    }catch(error){if(version===generation&&hasAccess())$('submit-status').textContent=error.message;}
    finally{submitting=false;updateButton();}
  };
  $('apply').onclick=async()=>{
    if(filling||scanning||!hasAccess())return;
    if(childForm&&!childForm.documentId){
      if(!$('enable-form').hidden)await $('enable-form').onclick();
      return;
    }
    resetResume();
    if(workday){
      const version=generation;
      await chrome.permissions.request({permissions:['downloads']}).catch(()=>false);
      if(version!==generation||!hasAccess())return;
      onApply();filling=true;updateButton();
      $('form-status').textContent='Opening Workday…';
      try{
        const reply=await chrome.runtime.sendMessage({type:'einer-workday-apply',tabId:getTabId(),url:currentUrl,profileId:selected()?.id});
        if(version===generation)workdayStatus=reply?.status||reply?.error||'Continue on Workday.';
      }catch{
        if(version===generation)workdayStatus='Check the Workday page and try again.';
      }finally{
        filling=false;
        if(version===generation&&hasAccess())$('form-status').textContent=workdayStatus;
        updateButton();
      }
      return;
    }
    const lever=/^https:\/\/jobs(?:\.eu)?\.lever\.co\/[^/]+\/[^/]+\/apply\/?(?:[?#]|$)/i.test(currentUrl);
    if(lever)$('form-status').textContent='Checking Lever résumé and job details…';
    const expectedAshby=ashbyFrame;
    const expectedChild=childForm;
    const needGreenhouse=!expectedChild&&!expectedAshby&&!snapshots.length&&permissions.length>0;
    const origins=needGreenhouse?permissions:expectedAshby?['https://jobs.ashbyhq.com/*']:[];
    const permission=origins.length||snapshots.length||hasPicker||lever?
      chrome.permissions.request({permissions:['downloads'],...(origins.length&&{origins})}):Promise.resolve(false);
    onApply();
    const granted=await permission.catch(()=>false);
    const downloadAllowed=granted||await chrome.permissions.contains({permissions:['downloads']});
    await scan({reloadProfiles:true});
    if(!hasAccess()||filling||scanning)return;
    if(!selected()){$('form-status').textContent='Choose a profile to fill this application.';return;}
    if(needGreenhouse&&!snapshots.length){
      $('form-status').textContent=granted?'Waiting for Greenhouse. Press Apply when the fields appear.':'Allow Greenhouse access to read the embedded form.';
      return;
    }
    if(expectedAshby!==ashbyFrame||expectedAshby&&!snapshots.length){
      $('form-status').textContent=expectedAshby!==ashbyFrame?'The job changed. Check the posting and retry.':
        'Allow Ashby access and wait for the job to load. Then press Apply again.';
      return;
    }
    if(expectedChild?.documentId!==childForm?.documentId||expectedChild?.parentId!==childForm?.parentId||
       expectedChild?.url!==childForm?.url||childForm&&!childForm.documentId){
      $('form-status').textContent='Application changed. Check the page and press Apply again.';return;
    }
    if(!snapshots.length&&!permissions.length&&currentUrl.startsWith('https://')){
      const child=childForm,topUrl=currentUrl;
      const tabId=getTabId(),url=child?.url||topUrl,profile=selected(),version=generation;
      let job,note='';
      filling=true;updateButton();$('fill-profile').disabled=true;
      const progress=message=>{$('form-status').textContent=message;};
      try{
        const owner=(await requireAccess()).email;
        const check=async()=>{
          const tab=await chrome.tabs.get(tabId);
          if(version!==generation||!hasAccess()||!tab.active||tab.url!==topUrl||getTabId()!==tabId||selected()?.id!==profile.id)
            throw Error('Application or profile changed. Press Apply again.');
          if(child)await checkEmbedding(tabId,child,job);
        };
        await check();
        progress('Checking Downloads…');
        const hit=downloadAllowed&&await findDownload(owner,profile,topUrl,{tabId,frameIds:[0]});
        await check();
        if(hit){
          customStatus=alreadyDownloaded;
          return;
        }
        if(child)job=await readParent(tabId,child,progress);
        const target=child?{tabId,documentIds:[child.documentId]}:{tabId,frameIds:[0]};
        const [frame]=await chrome.scripting.executeScript({target,func:()=>location.href});
        if(frame.result!==url)throw Error('Reopen the application.');
        let resumeRows=[];
        const onFields=fields=>{
          if(version!==generation||!hasAccess())return;
          customDocument=frame.documentId;customFields=[...fields,...resumeRows];
          render(true);
        };
        clearAnswers();onFields([]);
        progress('Scanning application fields…');
        let preparing,handled=false;
        const attach=async(scan)=>{
          const field=scan.fields[0];
          const show=status=>{
            resumeRows=scan.fields.map(f=>({...f,resume:true,status:f.existing?'existing':status}));
            onFields(customFields.filter(item=>!item.resume));
          };
          if(scan.fields.length!==1||!field.ready){
            show('failed');
            note=scan.fields.length===1&&field.existing?'Existing résumé kept. ':
              scan.fields.length===1&&field.reason?field.reason+' ':'Check the résumé upload manually. ';
            return;
          }
          show('pending');
          progress('Preparing résumé…');
          try{
            await check();
            const prepared=await preparing;
            if(prepared?.error)throw prepared.error;
            await check();
            const result=await chrome.runtime.sendMessage({type:'einer-tailored-apply',customResume:true,prepared,
              tabId,url,topUrl,frameId:frame.frameId,parentId:child?.parentId,documentId:frame.documentId,profileId:profile.id,downloadAllowed,
              request:{documentKey:scan.documentKey,id:field.id}});
            if(!result?.ok)throw Error(result?.error||'Check the résumé upload.');
            await check();
            show('filled');note=result.message+' ';
          }catch(error){show('failed');note=error.message+' ';}
        };
        const prepareResume=async(posting,scan)=>{
          resumeRows=scan.fields.map(f=>({...f,resume:true,status:f.existing?'existing':f.ready?'pending':'failed'}));
          onFields(customFields.filter(f=>!f.resume));
          if(!downloadAllowed||scan.fields.length!==1||!scan.fields[0].ready)return;
          const {id}=scan.fields[0];
          progress('Preparing résumé and application answers…');
          if(await findByHeading(profile,posting))throw Error(alreadyDownloaded);
          await check();
          preparing=tailoringRequest('',{...posting,profileId:profile.id,...(profile.browserScoped!==true&&{legacyProfile:true})})
            .then(task=>({task,posting,id}),error=>({error}));
          if(lever&&!child){
            handled=true;
            return attach(scan);
          }
        };
        const report=await fillRemaining({tabId,url,documentId:frame.documentId,custom:true,job,parentJob:!!child,profile,check,progress,onFields,prepareResume,
          getResumeTask:async()=>{
            const id=await letterTask(preparing,tailoringRequest,check,progress);
            await check();resumeTaskId=id;return id;
          }});
        await check();
        if(!handled){
          const [resume]=await chrome.scripting.executeScript({target:{tabId,documentIds:[frame.documentId]},
            func:()=>globalThis.einerControls.resumeScan()});
          if(resume.result.fields.length)await attach(resume.result);
          else{
            resumeRows=[];
            onFields(customFields.filter(f=>!f.resume));
            if(lever)note='No Lever résumé picker found. Check the application page. ';
          }
        }
        if(version===generation)customStatus=note+report.message;
      }catch(error){if(version===generation)customStatus=note+error.message;}
      finally{
        filling=false;$('fill-profile').disabled=false;updateButton();
        if(version===generation&&hasAccess())progress(customStatus);
      }
      return;
    }
    if(snapshots.length!==1){$('form-status').textContent='Open one Greenhouse, Ashby, Workable, Zoho Recruit or ApplyToJob application form to prepare its resume.';return;}
    clearAnswers();
    const browserInput=snapshots[0].frameId===0&&!snapshots[0].result.ashby&&!snapshots[0].result.jazz&&!snapshots[0].result.zoho&&!snapshots[0].result.workable;
    const inputTab=getTabId();
    filling=true;const version=generation, owner=selected().id, url=currentUrl;
    updateButton();$('fill-profile').disabled=true;render(true);
    try{
      if(browserInput) {
        if(snapshots.length!==1||snapshots[0].frameId!==0)throw Error('Open the application directly on Greenhouse to use browser mouse and keyboard.');
        if(!chrome.runtime.getManifest().permissions?.includes('debugger')||!await chrome.permissions.contains({permissions:['debugger']}))throw Error('Reload Einer in chrome://extensions to load its updated browser-input permission, then reopen the job page.');
      }
      await requireAccess();
      const running=await chrome.runtime.sendMessage({type:'einer-input-status',tabId:inputTab});
      if(running?.running)throw Error('Browser input is already running. Press Escape on the job page to stop.');
      if(version!==generation||!hasAccess())return;
      if((await chrome.tabs.get(getTabId())).url!==url)throw new Error('The page changed. Press Apply again on the new application.');
      const snapshot=snapshots[0],profile=selected(),values=buildValues(profile,snapshot.result.fields);
      $('form-status').textContent=snapshot.result.applicationUrl?'Opening application…':'Filling application fields…';
      const result=await chrome.runtime.sendMessage({type:'einer-tailored-apply',downloadAllowed,tabId:inputTab,documentId:snapshot.documentId,
        frameId:snapshot.frameId,greenhouse,url:snapshot.result.url,topUrl:url,profileId:profile.id,
        request:{documentKey:snapshot.result.documentKey,url:snapshot.result.url,owner,values,count:profile.education?.length||0}});
      if(!result?.ok)throw Error(result?.error||'Could not prepare the application.');
      if(version!==generation||!hasAccess())return;
      if(result.existing){
        $('form-status').textContent=alreadyDownloaded;
        return;
      }
      snapshot.result=result.result;
      $('form-status').textContent=snapshot.result.workable?'Review and submit on Workable.':snapshot.result.zoho?'Review the answers, complete any CAPTCHA and submit on Zoho Recruit.':snapshot.result.jazz?'Review the answers, complete any Human Check and submit on ApplyToJob.':'';
    }catch(error){if(version===generation)$('form-status').textContent=error.message||'Could not fill the form. Press Apply to retry.';}
    finally{filling=false;$('fill-profile').disabled=false;if(version===generation&&hasAccess())render(true);}
  };
  chrome.storage.onChanged.addListener((changes,area)=>{
    const state=changes['workday:'+getTabId()]?.newValue;
    if(area==='session'&&workday&&hasAccess()&&state&&workdayRegistrationRoute(state.posting,currentUrl)){
      workdayBusy=state.busy;
      $('form-status').textContent=state.status;
      updateButton();
    }
  });
  setInterval(()=>{if(!answering&&hasAccess()&&!$('application').hidden){if(submitting){
    const key='submit-result:'+getTabId();
    chrome.storage.session.get(key).then(data=>{if(submitting&&hasAccess()&&data[key]&&!data[key].done)$('submit-status').textContent=data[key].message;});
   }else if(!filling||workday)void scan();else chrome.storage.session.get('tailor-result:'+getTabId()).then(data=>{const state=data['tailor-result:'+getTabId()];if(state&&filling&&hasAccess())$('form-status').textContent=state.message;}).catch(()=>{});}},2000);
  return {reset,refresh:()=>scan({reloadProfiles:true})};
}
