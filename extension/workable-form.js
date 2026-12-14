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
 globalThis.einerWorkable={roots,applicationUrl,capture,kind,controls,label,selected,isGroup,prefix};
})();
