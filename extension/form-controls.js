// Isolated world, one instance per document. Never expose selectors or code to the model.
(()=>{
 if(globalThis.einerControls)return;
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
 function region(custom){
  if(!custom)return document;
  const forms=[...document.querySelectorAll('form,[role=form]:not(form *),[data-testid="application-form"]:not(form *)')].filter(form=>{
   if(form.closest('nav,header,footer,[role=search]')||form.querySelector('input[type=password]'))return false;
   const hint=[form.id,form.className,form.dataset.testid,form.getAttribute('aria-label'),form.getAttribute('action'),
    text(form.querySelector('h1,h2,h3')),text(form.querySelector('button[type=submit]'))].join(' ');
   return [...form.querySelectorAll('input,textarea,select')].some(visible)&&
    (/appl(?:y|ication)|candidate|careers?|resume|résumé/i.test(hint)||
     form.querySelector('input[type=file]')&&form.querySelector('input[type=email]')||
     /\b(apply|application|careers?|jobs?)\b/i.test(location.pathname)&&form.querySelectorAll('input:not([type=hidden]),textarea,select').length>=2);
  });
  return forms.length===1?forms[0]:null;
 }
 function fields(custom){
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
   if(check?members.some(x=>x.checked||x.indeterminate):el.tagName==='SELECT'?
    [...el.selectedOptions].some(o=>o.value&&!placeholder(o.text)):clean(el.value))continue;
   if(type==='combobox'&&el.parentElement?.querySelector('[class*="singleValue"],[class*="multiValue"],[aria-selected=true]'))continue;
   const nearby=el.closest('.field,.question,.form-group,.input-wrapper')?.querySelectorAll('label,.input-label');
   const title=check&&members.length>1?legend:label(el)||(nearby?.length===1?text(nearby[0]):'')||clean(el.placeholder)||
    clean(el.name).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
   if(!title||title.length>500)continue;
   const choices=check?members:el.tagName==='SELECT'?[...el.options].filter(o=>!o.matches(':disabled')&&o.value&&!placeholder(o.text)):
    el.list?[...el.list.options]:[];
   const options=choices.map(o=>check?label(o):clean(o.text||o.value));
   if(options.length>100||options.some(o=>!o||o.length>180)||new Set(options).size!==options.length)continue;
   if(!ids.has(el))ids.set(el,'f'+ ++serial);
   const info={id:ids.get(el),type,label:title,options,required:members.some(x=>x.required||x.getAttribute('aria-required')==='true'),
    placeholder:clean(el.placeholder).slice(0,180),section:legend.slice(0,160),help:refs(el,'aria-describedby').slice(0,400),
    limit:el.maxLength>0?Math.min(4000,el.maxLength):4000,min:el.min||'',max:el.max||''};
   rows.push({el,info,choices,check});
  }
  return rows;
 }
 async function fill(custom,field,values){
  const row=fields(custom)?.find(r=>r.info.id===field.id);
  if(!row||JSON.stringify(row.info)!==JSON.stringify(field)||!values?.length)return false;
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
   verify=()=>el.value===value;
  }
  await wait(180);
  return el.isConnected&&verify()&&el.validity.valid&&el.getAttribute('aria-invalid')!=='true';
 }
 globalThis.einerControls={revision:()=>revision,scan:custom=>fields(custom)?.map(row=>row.info)??null,fill};
})();
