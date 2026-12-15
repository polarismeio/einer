// Workable hosts the posting and application on separate pages.
(()=>{
 if(window!==top||location.origin!=='https://apply.workable.com'||globalThis.einerWorkable)return;
 const path=/^\/[\w-]+\/j\/[\w-]+\/?$/;
 const applying=()=>/^\/[\w-]+\/j\/[\w-]+\/apply\/?$/.test(location.pathname);
 const roots=()=>applying()?[...document.querySelectorAll('form[data-ui="application-form"]')]:[];
 const title=()=>document.querySelector('[data-ui="job-title"]')?.textContent.trim();
 const company=()=>document.querySelector('[data-ui="company-logo"] img')?.alt.trim()||document.title.replace(/ - (?:Application|Overview)$/i,'').split(' - ').at(-1).trim();
 function applicationUrl(){
  if(!path.test(location.pathname))return '';
  const link=document.querySelector('a[data-ui="application-form-tab"][href],a[data-ui="apply-button"][href]');
  if(!link)return '';
  const url=new URL(link.href);
  return url.origin===location.origin&&!url.username&&!url.password&&url.pathname.replace(/\/$/,'')===location.pathname.replace(/\/$/,'')+'/apply'?url.href:'';
 }
 let saved;
 function capture(posting){
  if(!applying())return null;
  if(posting){
   const {title:role,company:employer,description,source,link}=posting;
   if(link!==location.href||role!==title()||employer!==company())
    throw Error('Workable opened a different posting. No fields were filled.');
   saved={title:role,company:employer,description,source,url:link};
  }
  if(!saved||saved.url!==location.href||saved.title!==title()||saved.company!==company())
   throw Error('Open the Workable Overview and press Apply to load the full job description.');
  return saved;
 }
 // Direct application links and reloads do not have the Overview snapshot.
 // Use the same public posting as the application, without referral parameters.
 async function loadApplication(){
  if(!applying())return;
  if(document.querySelector('[data-ui="cookie-consent"][aria-modal=true]')?.getClientRects().length)
   throw Error('Choose your cookie settings on Workable, then press Apply again.');
  if(saved&&saved.url===location.href&&saved.title===title()&&saved.company===company())return;
  const link=location.href,role=title(),employer=company();
  const [,account,,code]=location.pathname.split('/');
  const overview=document.querySelector('a[data-ui="role-overview-tab"][href]');
  const expected='/'+account+'/j/'+code;
  if(!role||!employer||roots().length!==1||overview&&(overview.origin!==location.origin||overview.pathname.replace(/\/$/,'')!==expected))
   throw Error('Check the Workable job title and application before retrying.');
  let data;
  try{
   const response=await fetch('/api/v2/accounts/'+account+'/jobs/'+code,{
    credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(12000)
   });
   if(!response.ok)throw Error();
   data=await response.json();
  }catch{
   throw Error('Could not load the job description. Open Workable Overview and press Apply.');
  }
  if(data?.shortcode!==code||data.title?.trim()!==role||location.href!==link||company()!==employer||title()!==role)
   throw Error('Workable returned a different job. No résumé was uploaded.');
  const sections=[data.description,data.requirements,data.benefits].filter(part=>typeof part==='string');
  const description=sections.map(part=>{
   const template=document.createElement('template');
   template.innerHTML=part;
   template.content.querySelectorAll('script,style,form,iframe,noscript').forEach(node=>node.remove());
   template.content.querySelectorAll('br,p,li,div,h1,h2,h3,h4').forEach(node=>node.after('\n'));
   return template.content.textContent.replace(/[ \t]+/g,' ').replace(/\n{3,}/g,'\n\n').trim();
  }).filter(Boolean).join('\n\n');
  if(description.length<100||description.length>150000)
   throw Error('Open Workable Overview to load the complete job description.');
  capture({title:role,company:employer,description,source:'workable:posting',link});
 }
 const names={firstname:'firstName',lastname:'lastName',email:'email',phone:'phone',address:'addressLine',linkedin:'linkedinUrl',website:'website'};
 function kind(el){
  if(Object.hasOwn(names,el.name))return names[el.name];
  if(!/^(?:CA|QA)_/.test(el.name)||!['text','url'].includes(el.type))return '';
  const question=label(el).replace(/\s*\(optional\)$/i,'').trim();
  if(/^linkedin(?: profile)?(?: url| link)?$/i.test(question))return 'linkedinUrl';
  if(/^location\s*\(city,\s*country\)$/i.test(question))return 'location';
  if(/^where can we see your work\?.*github/i.test(question))return 'workSample';
  return '';
 }
 const isGroup=el=>el.type==='radio'&&!!el.closest('fieldset');
 function controls(){
  return roots().flatMap(form=>[...form.querySelectorAll('input,textarea,select')]).filter(el=>{
   if(el.closest('[data-ui="education"],[data-ui="experience"]'))return false;
   if(['hidden','file','button','submit','password','checkbox'].includes(el.type))return false;
   if(isGroup(el))return el.name.startsWith('QA_')&&el.closest('fieldset').querySelector('input[type=radio]')===el;
   return kind(el)||el.name==='cover_letter'||el.name==='summary'||el.name.startsWith('QA_');
  });
 }
 function label(el){
  if(el.matches(opener))return "Import resume from My computer";
  const source=isGroup(el)?el.closest('fieldset'):el;
  const id=source.getAttribute('aria-labelledby')?.split(/\s+/)[0];
  return (document.getElementById(id)?.textContent||el.labels?.[0]?.textContent||el.name||'Resume').replace(/^\s*\*\s*/,'').trim();
 }
 function selected(el){
  if(!isGroup(el))return null;
  const checked=el.closest('fieldset').querySelector('input:checked');
  const text=checked?.labels?.[0]?.textContent.trim()||checked?.value||'';
  return {text,token:text};
 }
 const prefix=el=>el.closest('[data-ui="phone"]')?.querySelector('.iti__selected-country')?.getAttribute('aria-label')?.match(/\+\d{1,4}/)?.[0];
 // The import input only exists while the menu is open. Track its opener
 // through generation and resolve the associated My computer control at upload.
 const opener='[data-ui="autofill-button"] button[aria-controls][type=button]';
 const attachment='input[type=file][data-ui="resume"]';
 function resumeTargets(){
  return roots().flatMap(form=>{
   const buttons=[...form.querySelectorAll(opener)];
   return buttons.length?buttons:[...form.querySelectorAll(attachment)].filter(el=>!el.disabled);
  });
 }
 function uploadState(){
  const [form]=roots();
  const input=form?.querySelector(attachment);
  // Workable may replace the file input with a filename after parsing.
  const area=[...form?.querySelectorAll('[data-ui="section-fields"] > *')||[]].find(row=>
   [...row.querySelectorAll('strong')].some(label=>/^(resume|résumé|cv)$/i.test(label.textContent.trim())))||
   input?.closest('[data-role="dropzone"]')||input?.parentElement;
  const name=input?.files?.[0]?.name||[...area?.querySelectorAll('span,a,[title],[data-role="filename"]')||[]]
   .flatMap(el=>[el.title,el.textContent.trim()]).find(value=>/^[^\\/\n]+\.(pdf|docx?|odt|rtf)$/i.test(value))||'';
  return {attached:!!name,filename:name,uploading:!!document.querySelector('[data-ui="resume-checklist-loader"]')};
 }
 async function importResume(button,transfer,valid,pause){
  const form=button.closest('form');
  const file=transfer.files[0];
  if(button.disabled||!valid()||!roots().includes(form))throw Error('Workable import is unavailable. Check the application.');
  if(button.getAttribute('aria-expanded')!=='true')button.click();
  let input;
  for(let i=0;i<40;i++){
   if(!valid()||!button.isConnected||!roots().includes(form))throw Error('The Workable application changed.');
   const menu=document.getElementById(button.getAttribute('aria-controls'));
   const matches=menu?.querySelectorAll('input[type=file][data-ui="autofill-computer"]');
   if(matches?.length===1){input=matches[0];break;}
   await pause(100);
  }
  if(!input||input.disabled||input.files.length)throw Error('Check Import resume from → My computer on Workable.');
  const state=uploadState();
  if(state.attached||state.uploading)throw Error('Workable already has a résumé. Review the attachment.');
  const before=new Map(controls().map(el=>[el.name,el.value]));
  input.files=transfer.files;
  input.dispatchEvent(new Event('input',{bubbles:true}));
  if(!valid()||input.files[0]!==file)throw Error('The Workable file selection changed.');
  input.dispatchEvent(new Event('change',{bubbles:true}));
  let busy=false,stable=0;
  const deadline=Date.now()+60000;
  while(Date.now()<deadline){
   if(!valid())throw Error('The Workable application changed during import.');
   const current=uploadState();
   if(current.uploading){busy=true;stable=0;}
   else if(roots().length===1){
    const [active]=roots();
    if(active.querySelector('[data-ui="close-danger-alert"]')||active.querySelector(attachment)?.getAttribute('aria-invalid')==='true')
     throw Error('Workable rejected the résumé import. Check the file before retrying.');
    if(current.attached&&current.filename!==file.name)throw Error('Workable shows a different résumé. Review it before continuing.');
    const populated=controls().some(el=>kind(el)&&el.value.trim()&&el.value!==before.get(el.name));
    const success=active.querySelector('[data-ui="close-success-alert"]');
    if(current.attached&&(busy||populated||success)){
     if(++stable>=4)return {name:file.name,size:file.size,status:'parsed'};
    }else stable=0;
   }
   await pause(250);
  }
  throw Error('Workable did not confirm the import. Check the résumé and parsed fields before retrying.');
 }
 // Workable uses local Update buttons for history, separate from form submission.
 async function fillHistory(history,{setText,pause,valid,check}){
  const review=[];
  for(const section of ['education','experience']){
   const boxes=roots().flatMap(form=>[...form.querySelectorAll('[data-ui="'+section+'"]')]);
   if(boxes.length!==1)continue;
   const box=boxes[0],entries=history[section];
   const count=()=>box.querySelectorAll('[data-ui="group"]').length;
   const button=name=>box.querySelector('button[type=button][data-ui="'+name+'-section"]');
   const active=()=>valid()&&box.isConnected&&roots().some(form=>form.contains(box));
   const warn=()=>review.push(section==='education'?'Education':'Experience');
   // Do not append to a parsed list or take over a user's open editor.
   if(count()||button('save')||!entries.length){
    if(button('save')||!count()||count()<entries.length)warn();
    continue;
   }
   let incomplete=false;
   // Workable prepends each saved row. Keep the profile order.
   for(const [index,entry] of [...entries].reverse().entries()){
    const key=section==='education'?'school':'title';
    if(!entry[key]?.trim()){incomplete=true;break;}
    await check();
    if(!active()||count()!==index||button('save')||!button('add')||button('add').disabled){incomplete=true;break;}
    button('add').click();
    for(let n=0;n<30&&active()&&!button('save');n++)await pause(80);
    await pause(300);
    const unchanged=()=>active()&&count()===index&&!!button('save');
    if(!unchanged()){incomplete=true;break;}
    const input=name=>box.querySelector('[name="'+name+'"]');
    for(const [name,value] of Object.entries(entry)){
     if(!unchanged()||!value||typeof value!=='string'||!value.trim())continue;
     const el=input(name);
     if(!el||el.disabled||el.readOnly||el.value||el.maxLength>=0&&value.length>el.maxLength){incomplete=true;continue;}
     setText(el,value,false);
     await pause(60);
    }
    if(!unchanged()){incomplete=true;break;}
    const current=input('current');
    if(entry.current&&!current?.checked){
     if(current&&!current.disabled)current.click();
     else incomplete=true;
    }
    for(const name of ['start_date','end_date']){
     const date=entry[name];
     if(!date?.month||!unchanged())continue;
     if(!await chooseMonth(input(name),date,unchanged,pause))incomplete=true;
    }
    await check();
    if(!unchanged()||input(key)?.value.trim()!==entry[key].trim()||button('save').disabled){incomplete=true;break;}
    button('save').click();
    for(let n=0;n<30&&active()&&count()===index;n++)await pause(80);
    if(!active()||count()!==index+1||button('save')){incomplete=true;break;}
   }
   if(incomplete)warn();
  }
  return review;
 }
 async function chooseMonth(input,date,valid,pause){
  if(!input||input.disabled||input.value||input.placeholder!=='MM/YYYY')return false;
  input.focus({preventScroll:true});
  input.click();
  try{
   for(let i=0;i<100&&valid()&&input.isConnected;i++){
    await pause(40);
    const calendars=document.querySelectorAll('.react-datepicker');
    if(!valid()||calendars.length!==1)return false;
    const calendar=calendars[0];
    const option=calendar.querySelector('.react-datepicker__month-'+(Number(date.month)-1));
    const year=Number(option?.getAttribute('aria-label')?.match(/\d{4}$/)?.[0]);
    if(!year)return false;
    if(year===Number(date.year)){
     if(option.getAttribute('aria-disabled')==='true'||option.classList.contains('react-datepicker__month-text--disabled'))return false;
     option.click();
     await pause(80);
     return input.value===date.month+'/'+date.year;
    }
    const dir=year>Number(date.year)?'previous':'next';
    const nav=calendar.querySelector('button.react-datepicker__navigation--'+dir);
    if(!nav||nav.disabled)return false;
    nav.click();
   }
   return false;
  }finally{input.blur();}
 }
 globalThis.einerWorkable={loadApplication,fillHistory,resumeTargets,uploadState,importResume,roots,applicationUrl,capture,kind,controls,label,selected,isGroup,prefix};
})();
