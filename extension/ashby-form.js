// DOM differences for hosted Ashby applications. The common form engine
// owns document identity, profile ownership and verification of retained values.
(() => {
 if(location.hostname!=='jobs.ashbyhq.com'||location.protocol!=='https:'||globalThis.einerAshby)return;
 const entry=el=>el.closest('[data-field-path]');
 const group=el=>el.closest('fieldset');
 const heading=el=>entry(el)?.querySelector('.ashby-application-form-question-title');
 const isGroup=el=>['radio','checkbox'].includes(el.type)&&!!group(el);
 const isCity=el=>entry(el)?.dataset.fieldPath==='_systemfield_location'&&el.getAttribute('role')==='combobox';
 const roots=()=>/^\/[^/]+\/[^/]+\/application\/?$/.test(location.pathname)?
  [...document.querySelectorAll('.ashby-application-form-container,.ashby-survey-form-container')]:[];
 function applicationUrl(){
  if(!/^\/[^/]+\/[^/]+\/?$/.test(location.pathname))return '';
  const links=document.querySelectorAll('a#job-application-form[role="tab"][href]');
  if(links.length!==1)return '';
  const link=new URL(links[0].href);
  const expected=location.pathname.replace(/\/$/,'')+'/application';
  return link.origin===location.origin&&!link.username&&!link.password&&link.pathname.replace(/\/$/,'')===expected?link.href:'';
 }
 function controls(){
  return [...new Set(roots().flatMap(root=>[...root.querySelectorAll('[data-field-path] input,[data-field-path] textarea,[data-field-path] select')]))]
   .filter(el=>!['file','hidden','button','submit','password'].includes(el.type)&&el.name!=='communicationConsent'&&heading(el)&&
    (!['radio','checkbox'].includes(el.type)||isGroup(el)&&group(el).querySelector('input[type="'+el.type+'"]')===el));
 }
 function selected(el){
  if(isCity(el))return {text:el.value,token:el.value};
  if(!isGroup(el))return null;
  const text=[...group(el).querySelectorAll('input:checked')].map(node=>node.labels?.[0]?.textContent.trim()||node.value).join(', ');
  return {text,token:text};
 }
 async function chooseCity(el,answer,{setText,optionsFor,match,valid,pause}){
  if(el.value)return false;
  el.focus({preventScroll:true});
  if(!valid()||document.activeElement!==el)return false;
  setText(el,answer.value,false);
  for(let i=0;i<60;i++){
   await pause(80);
   if(!valid()||!el.isConnected||el.value!==answer.value||document.activeElement!==el)return false;
   const option=match(optionsFor(el));
   if(!option)continue;
   const text=option.textContent.trim();
   option.click();
   await pause(150);
   return el.value===text&&el.getAttribute('aria-expanded')!=='true';
  }
  if(valid()&&el.value===answer.value){setText(el,'',false);el.blur();}
  return false;
 }
 // The input retains its file even after Ashby reports a rejected upload.
 async function checkUpload(el,file,valid,pause){
  const wrapper=entry(el);
  for(let i=0;i<20;i++){
   await pause(150);
   if(!valid()||!wrapper.isConnected)throw Error('The application changed. Check the résumé on Ashby.');
   const errors=document.querySelectorAll('[data-highlight="negative"],[role="alert"]');
   if([...errors].some(node=>node.textContent.includes(file.name)&&/failed|error|rejected/i.test(node.textContent))||
      wrapper.querySelector('[aria-invalid="true"],[data-highlight="negative"]'))
    throw Error('Ashby could not upload the résumé. Retry with the PDF in Downloads/Einer.');
  }
  if(!wrapper.innerText.includes(file.name)||el.files?.[0]?.name!==file.name)
   throw Error('Check the résumé on Ashby. The PDF is in Downloads/Einer.');
  return {name:file.name,size:file.size,status:'selected'};
 }
 globalThis.einerAshby={applicationUrl,roots,controls,selected,isGroup,isCity,chooseCity,checkUpload,
  title:el=>isCity(el)?'Location (City)':heading(el)?.textContent.trim(),
  required:el=>!!heading(el)?.matches('[class*="_required_"],[aria-required="true"]'),
  resume:el=>el.id==='_systemfield_resume'&&entry(el)?.dataset.fieldPath==='_systemfield_resume'};
})();
