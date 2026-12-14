// Isolated world, one instance per document. Never expose selectors or code to the model.
(()=>{
 if(globalThis.einerControls?.version===6)return;
 const ids=new WeakMap();
 let revision=0;
 document.addEventListener('keydown',event=>{if(event.isTrusted&&event.key==='Escape')revision++;},true);
 let serial=0;
 const clean=s=>(s||'').replace(/\s+/g,' ').trim();
 const text=node=>{
  if(!node)return '';
  const copy=node.cloneNode(true);
  copy.querySelectorAll('input,textarea,select,button,script,style,[hidden]').forEach(child=>child.remove());
  return clean(copy.textContent);
 };
 const refs=(el,name)=>clean(el.getAttribute(name)).split(' ').map(id=>text(document.getElementById(id))).join(' ').trim();
 const label=el=>refs(el,'aria-labelledby')||clean(el.getAttribute('aria-label'))||text(el.labels?.[0]);
 const visible=el=>(!el.checkVisibility||el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&el.getClientRects().length&&!el.closest('[hidden],[inert],[aria-hidden=true]')&&getComputedStyle(el).visibility==='visible';
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const placeholder=s=>/^(?:[-–— ]*|(?:please )?(?:select|choose)(?: (?:one|an? option))?[. …-]*)$/i.test(clean(s));
 const excluded='nav,header,footer,[role=search],[role=navigation],[role=dialog][aria-label*="login" i]';
 const unsafe='input[type=password],input[autocomplete="one-time-code"],input[autocomplete^="cc-"]';
 const structural='form,[role=form],[data-testid="application-form"]';
 function contextLabel(el){
  const direct=label(el);
  if(direct)return direct;
  // Legacy layouts often put unlinked labels beside a nested phone widget.
  for(let row=el.parentElement;row&&!row.matches('form,body');row=row.parentElement){
   if(row.querySelectorAll('input:not([type=hidden]):not([type=search]),textarea,select').length!==1)break;
   const labels=row.querySelectorAll('label,.input-label,.control-label,th,dt');
   if(labels.length===1)return text(labels[0]);
   const first=row.firstElementChild;
   if(first&&!first.contains(el)&&first.matches('td,span,div')&&!first.querySelector('input,button,a,select')){
    const value=text(first);
    if(value&&value.length<=100&&/[:*]/.test(value))return value;
   }
  }
  return '';
 }
 function region(custom){
  if(!custom)return document;
  const route=location.pathname+location.hash.split('?')[0];
  const application=/(?:^|[#/._-])(?:apply|application|candidate|careers?|jobs?)(?:$|[#/._-])/i.test(route)||
   [...document.querySelectorAll('h1,h2,h3,h4,[role=heading]')].some(el=>visible(el)&&/\b(applying for|job application|apply for|candidate information)\b/i.test(text(el)));
  const usable=el=>visible(el)&&!el.matches('[type=hidden],[type=button],[type=submit],[type=search]')&&!el.closest(excluded);
  const forms=[...document.querySelectorAll(structural)].filter(form=>{
   if(form.closest(excluded)||form.querySelector(unsafe)||form.parentElement?.closest(structural))return false;
   const hint=[form.id,form.className,form.dataset.testid,form.getAttribute('aria-label'),form.getAttribute('action'),
    text(form.querySelector('h1,h2,h3')),text(form.querySelector('button[type=submit]'))].join(' ');
   const count=[...form.querySelectorAll('input,textarea,select')].filter(usable).length;
   return count>0&&!/newsletter|subscribe|sign.?in|log.?in|job.alert|search/i.test(hint)&&
    (/appl(?:y|ication)|candidate|careers?|resume|résumé/i.test(hint)||
     form.querySelector('input[type=file]')&&form.querySelector('input[type=email]')||application&&count>=2);
  });
  if(forms.length)return forms.length===1?forms[0]:null;
  if(!application)return null;
  // For a form-less application step require a unique bounded container with
  // an application action. Never scan the whole document as the custom form.
  const candidates=new Set();
  for(const action of document.querySelectorAll('button,a,[role=button],input[type=submit],input[type=button]')){
   if(!visible(action)||action.closest(structural+','+excluded)||
      !/^(continue|next(?: step)?|save and continue|apply(?: now)?|submit(?: application)?)$/i.test(clean(action.innerText||action.value)))continue;
   for(let node=action.parentElement;node&&node!==document.body;node=node.parentElement){
    if(node.querySelector(unsafe+','+structural))break;
    const inputs=[...node.querySelectorAll('input,textarea,select')].filter(usable);
    if(!inputs.length)continue;
    if(inputs.length>=2||node.matches('main,section,[role=main]')||node.querySelector('h1,h2,h3,h4')){
     candidates.add(node);break;
    }
   }
  }
  return candidates.size===1?[...candidates][0]:null;
 }
 function fields(custom,inventory=false){
  const root=region(custom);
  if(!root)return null;
  const controls=[...root.querySelectorAll('input,textarea,select')].filter(el=>
   visible(el)&&!el.matches('[autocomplete*=password],[autocomplete=one-time-code],[autocomplete^=cc-]')&&!el.matches(':disabled,[readonly],[aria-disabled=true]')&&
   !el.closest('header,nav,footer,[role=search],form:has(input[type=password])'));
  const seen=new Set(), rows=[];
  for(const el of controls){
   if(seen.has(el))continue;
   const type=el.tagName==='SELECT'?el.multiple?'multiple':'select':
    el.tagName==='TEXTAREA'?'textarea':el.getAttribute('role')==='combobox'||el.list?'combobox':el.type;
   if(!['text','email','tel','textarea','number','date','select','multiple','radio','checkbox','combobox','url'].includes(type))continue;
   const group=el.closest('fieldset,[role=group],[role=radiogroup]');
   const legend=text(group?.querySelector(':scope > legend'))||group&&label(group)||'';
   const check=type==='checkbox'||type==='radio';
   const members=check?controls.filter(x=>x.type===el.type&&x.form===el.form&&
    (el.name&&el.name===x.name||x===el||type==='checkbox'&&legend&&x.closest('fieldset,[role=group]')===group)):[el];
   members.forEach(x=>seen.add(x));
   const occupied=Boolean(check?members.some(x=>x.checked||x.indeterminate):el.tagName==='SELECT'?
    [...el.selectedOptions].some(o=>o.value&&!placeholder(o.text)):clean(el.value))||
    Boolean(type==='combobox'&&el.parentElement?.querySelector('[class*="singleValue"],[class*="multiValue"],[aria-selected=true]'));
   if(occupied&&!inventory)continue;

   const rawTitle=check&&members.length>1?legend:contextLabel(el)||clean(el.placeholder)||
    clean(el.name||el.id||(['tel','email'].includes(type)?type:'')).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
   const title=rawTitle.replace(/(?:\s*\*+\s*(?:required)?|\s*\(required\))\s*$/i,'').trim();
   if(!title||title.length>500)continue;
   const choices=check?members:el.tagName==='SELECT'?[...el.options].filter(o=>!o.matches(':disabled')&&o.value&&!placeholder(o.text)):
    el.list?[...el.list.options]:[];
   const options=choices.map(o=>check?label(o):clean(o.text||o.value));
   if(options.length>100||options.some(o=>!o||o.length>180)||new Set(options).size!==options.length)continue;
   if(!ids.has(el))ids.set(el,'f'+ ++serial);
   const phone=el.closest('.iti,.intl-tel-input,[data-phone-input]');
   const flag=phone?.querySelector('.iti__selected-country,.iti__selected-flag,.selected-flag');
   const dialCode=[flag?.title,flag?.getAttribute('aria-label'),phone?.querySelector('.iti__selected-dial-code,.selected-dial-code')?.textContent].join(' ').match(/\+\d{1,4}/)?.[0];
   const info={id:ids.get(el),type,label:title,options,...(phone&&['tel','text'].includes(type)?{dialCode:dialCode||''}:{}),required:/\*|\(required\)$/i.test(rawTitle)||members.some(x=>x.required||x.getAttribute('aria-required')==='true'),
    placeholder:clean(el.placeholder).slice(0,180),section:legend.slice(0,160),help:refs(el,'aria-describedby').slice(0,400),
    limit:el.maxLength>0?Math.min(4000,el.maxLength):4000,min:el.min||'',max:el.max||''};
   if(inventory&&occupied){
    rows.push({info:{id:info.id,label:title,required:info.required,occupied:true,
     valid:members.every(x=>x.validity.valid&&x.getAttribute('aria-invalid')!=='true')}});
   }else rows.push({el,info,choices,check});
  }
  return rows;
 }
 async function fill(custom,field,values){
  const row=fields(custom)?.find(r=>r.info.id===field.id);
  // chrome.scripting may reorder object keys. Compare the complete field
  // snapshot by key while retaining the order of the choices.
  if(!row||!values?.length||Object.keys(row.info).length!==Object.keys(field).length||
     !Object.entries(row.info).every(([key,value])=>Object.hasOwn(field,key)&&JSON.stringify(value)===JSON.stringify(field[key])))return false;
  const {el,info,choices,check}=row;
  const selected=values.map(value=>choices[info.options.indexOf(value)]);
  if(values.length>1&&!['multiple','checkbox'].includes(info.type))return false;
  if(info.options.length&&selected.some(o=>!o))return false;
  const emit=()=>['input','change'].forEach(name=>el.dispatchEvent(new Event(name,{bubbles:true})));
  let verify;
  if(check){
   for(const node of selected){
    if(!node||!visible(node)||node.checked||node.disabled||label(node)!==info.options[choices.indexOf(node)])return false;
    node.click();
   }
   verify=()=>selected.every(node=>node.checked&&node.isConnected);
  }else if(el.tagName==='SELECT'){
   if(!info.options.length)return false;
   for(const option of el.options)option.selected=selected.includes(option);
   emit();
   verify=()=>selected.every(node=>node.selected);
  }else{
   const value=values[0];
   if(!value||value.length>info.limit)return false;
   const probe=el.cloneNode();
   probe.value=value;
   if(probe.value!==value||!probe.validity.valid)return false;
   const set=value=>Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),'value').set.call(el,value);
   el.focus();
   if(el.value||!el.isConnected)return false;
   set(value);
   emit();
   if(info.type==='combobox'&&!el.list){
    let match;
    for(let i=0;i<10&&!match;i++){
     await wait(100);
     if(!el.isConnected||el.value!==value)return false;
     const list=document.getElementById(el.getAttribute('aria-controls')||el.getAttribute('aria-owns'));
     const hits=[...(list?.querySelectorAll('[role=option]:not([aria-disabled=true])')||[])]
      .filter(o=>visible(o)&&clean(o.textContent).toLowerCase()===value.toLowerCase());
     if(hits.length===1)match=hits[0];
    }
    if(!match||match.closest('a,button:not([type=button])')){set('');emit();return false;}
    match.click();
   }
   el.blur();
   verify=()=>info.dialCode!==undefined?el.value.replace(/[^0-9]/g,'')===value.replace(/[^0-9]/g,''):el.value===value;
  }
  await wait(180);
  return el.isConnected&&verify()&&el.validity.valid&&el.getAttribute('aria-invalid')!=='true';
 }
 // A visible drop zone can own a hidden native picker. Require an explicit
 // résumé label and keep file controls out of the text/AI scan.
 function resumeTargets(){
  const root=region(true);
  if(!root||window!==window.top||location.protocol!=='https:')return [];
  return [...root.querySelectorAll('input[type=file]')].flatMap(el=>{
   // A separate upload button can trigger an anonymous picker. Only associate
   // an unlinked label when it shares a single-control field with the picker.
   const button=[...el.parentElement.querySelectorAll('button[type=button],[role=button]')]
    .find(node=>visible(node)&&/\b(upload|attach|choose|select|browse|replace|remove)\b/i.test(text(node)||label(node)));
   const group=el.closest('[data-slot=field],[role=group],fieldset,.form-group')||el.parentElement.parentElement;
   const detached=group&&group!==root&&group.querySelectorAll('input:not([type=hidden]),textarea,select').length===1&&
    group.querySelectorAll('label').length===1?group.querySelector('label'):null;
   const nearby=detached&&visible(detached)&&(!detached.htmlFor||detached.control===el)?text(detached):'';
   const title=label(el)||nearby||el.name.replace(/[_-]/g,' ');
   if(!/\b(?:resume|cv|curriculum vitae)\b/i.test(title.normalize('NFD').replace(/\p{M}/gu,''))||
      /cover|portfolio|photo|supporting|additional|other document/i.test([title,el.name,el.id].join(' ')))return [];
   const zone=el.closest('[role=button],label,.dropzone,[data-dropzone]');
   if(!visible(el)&&!visible(zone||el)&&![...el.labels].some(visible)&&!(button&&nearby))return [];
   if(!ids.has(el))ids.set(el,'cv'+ ++serial);
   const accepts=!el.accept||el.accept.split(',').some(t=>/^(?:\.pdf|application\/(?:pdf|\*)|\*\/\*)$/i.test(t.trim()));
   // File pickers are frequently replaced after selection. Find the containing
   // field so a sibling preview can confirm the original upload.
   let box=button&&nearby?group:zone||el.parentElement;
   for(let parent=box;parent&&parent!==root;parent=parent.parentElement){
    if(parent.querySelectorAll('input[type=file]').length!==1)break;
    if(parent.querySelector('.dz-message,[data-dropzone],[data-dz-name],[data-upload-preview]')&&
       [...parent.querySelectorAll('label')].some(node=>/resume|résumé|\bcv\b/i.test(text(node)))){
     box=parent;break;
    }
   }
   const busy=button?.matches(':disabled,[aria-disabled=true]')||!!box.closest('[aria-busy=true]')||!!box.querySelector('.dz-processing:not(.dz-complete)')||
    [...box.querySelectorAll('[role=progressbar]')].some(visible);
   const existing=el.files.length>0||!!box.querySelector('.dz-success,[data-upload-complete=true]')||/\S+\.(pdf|docx?|rtf)\b/i.test(box.innerText);
   const limit=box.innerText.match(/(\d+(?:\.\d+)?)\s*(MB|KB)\b/i);
   const max=limit?Number(limit[1])*(limit[2].toUpperCase()==='KB'?1024:1024*1024):5*1024*1024;
   return [{el,box,info:{id:ids.get(el),label:title.replace(/\s*\*\s*required$/i,''),required:el.required||title.includes('*')||el.getAttribute('aria-required')==='true',
    accept:el.accept,existing,max,ready:accepts&&!busy&&!existing&&!el.matches(':disabled,[aria-disabled=true]')}}];
  });
 }
 function resumeScan(){
  const fields=resumeTargets().map(r=>r.info);
  return {url:location.href,documentKey:String(revision),fields,attached:fields.some(f=>f.existing)};
 }
 async function attachResume({url,documentKey,id,file}){
  const rows=resumeTargets(),row=rows[0];
  if(url!==location.href||documentKey!==String(revision)||rows.length!==1||row.info.id!==id||!row.info.ready)
   throw Error('Résumé field changed. Check the application before retrying.');
  if(file.size>row.info.max)throw Error('The PDF exceeds the upload limit.');
  const transfer=new DataTransfer();
  const upload=new File([Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0))],file.name,{type:'application/pdf'});
  transfer.items.add(upload);
  const managed=!!row.box.querySelector('.dz-message,[data-upload-preview]');
  row.el.files=transfer.files;
  for(const name of ['input','change'])row.el.dispatchEvent(new Event(name,{bubbles:true}));
  for(let poll=0;poll<60;poll++){
   await wait(250);
   if(url!==location.href||documentKey!==String(revision)||!row.box.isConnected)break;
   if(row.el.getAttribute('aria-invalid')==='true'||row.box.querySelector('.dz-error,[data-upload-error=true]'))break;
   const progress=row.box.querySelector('.dz-processing:not(.dz-complete),[aria-busy=true],[role=progressbar]');
   if(progress&&visible(progress))continue;
   const preview=[...row.box.querySelectorAll('[data-dz-name],[data-upload-preview],.file-name,[data-filename],span,p,a')]
    .some(node=>visible(node)&&clean(node.innerText)===file.name);
   const completed=row.box.querySelector('.dz-success,[data-upload-complete=true]')||
    [...row.box.querySelectorAll('input[name*=url]:enabled')].some(input=>input.value);
   if(preview&&(completed||!row.box.querySelector('.dz-message')))return {status:'attached'};
   if(!managed&&poll>=1&&row.el.isConnected&&row.el.validity.valid&&row.el.files[0]===upload)return {status:'selected'};
  }
  throw Error('Check the résumé on the page. Could not verify selection.');
 }
 globalThis.einerControls={version:6,resumeScan,attachResume,revision:()=>revision,scan:(custom,inventory)=>fields(custom,inventory)?.map(row=>row.info)??null,fill};
})();
