// Workable hosts the posting and application on separate pages.
(()=>{
 if(window!==top||location.origin!=='https://apply.workable.com'||globalThis.einerWorkable)return;
 const path=/^\/[\w-]+\/j\/[\w-]+\/?$/;
 const applying=()=>/^\/[\w-]+\/j\/[\w-]+\/apply\/?$/.test(location.pathname);
 const roots=()=>applying()?[...document.querySelectorAll('form[data-ui="application-form"]')]:[];
 const title=()=>document.querySelector('[data-ui="job-title"]')?.textContent.trim();
 const company=()=>document.querySelector('[data-ui="company-logo"] img')?.alt.trim()||document.title.split(' - ').at(-1).trim();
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
 const names={firstname:'firstName',lastname:'lastName',email:'email',phone:'phone',address:'addressLine',linkedin:'linkedinUrl',website:'website'};
 const kind=el=>Object.hasOwn(names,el.name)?names[el.name]:'';
 const isGroup=el=>el.type==='radio'&&!!el.closest('fieldset');
 function controls(){
  return roots().flatMap(form=>[...form.querySelectorAll('input,textarea,select')]).filter(el=>{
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
 globalThis.einerWorkable={resumeTargets,uploadState,importResume,roots,applicationUrl,capture,kind,controls,label,selected,isGroup,prefix};
})();
