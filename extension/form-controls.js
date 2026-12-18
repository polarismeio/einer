// Isolated world, one instance per document. Never expose selectors or code to the model.
(()=>{
 if(globalThis.einerControls?.version===17)return;
 const ids=new WeakMap(),checks=new WeakMap();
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
 const refs=(el,name)=>clean(el.getAttribute(name)).split(' ').map(id=>text(el.getRootNode().getElementById(id))).join(' ').trim();
 const label=el=>{
  const wrapper=el.labels?.[0];
  // Wrapped fields can include the entire dropdown, validation and upload state.
  const caption=wrapper?.querySelector(':scope > .application-label,:scope > [data-slot="field-label"]');
  const value=refs(el,'aria-labelledby')||clean(el.getAttribute('aria-label'))||text(caption||wrapper);
  return value.replace(/[✱∗＊✳]+$/u,'*');
 };
 const visible=el=>(!el.checkVisibility||el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true}))&&el.getClientRects().length&&!el.closest('[hidden],[inert],[aria-hidden=true]')&&getComputedStyle(el).visibility==='visible';
 // Some layouts pair unnamed radio buttons under a detached question.
 function unnamedGroup(el){
  if(el.type!=='radio'||el.name||!label(el)||el.closest('fieldset,[role=radiogroup]'))return null;
  for(let row=el.parentElement;row&&!row.matches('form,body');row=row.parentElement){
   const inputs=[...row.querySelectorAll('input:not([type=hidden]),textarea,select')];
   if(inputs.some(x=>x.type!=='radio'||x.name))break;
   if(inputs.length<2)continue;
   const first=row.firstElementChild;
   if(!first||first.querySelector('input,label,button')||!visible(first))continue;
   const title=text(first);
   if(title.length<=500&&/[?*]/.test(title)&&inputs.every(x=>label(x)))return {row,title};
  }
  return null;
 }
 // Styled controls may hide the input and display only its linked label.
 function visibleControl(el){
  if(visible(el))return true;
  if(!el.matches('input[type=checkbox],input[type=radio]')||el.closest('[hidden],[inert],[aria-hidden=true]'))return false;
  const group=el.closest('fieldset,[role=group],[role=radiogroup]');
  return [...el.labels].some(item=>(group?group.contains(item):el.type==='checkbox'||unnamedGroup(el))&&visible(item)&&text(item));
 }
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
    if(value&&value.length<=500&&(/[:*?]/.test(value)||/^(linkedin( profile)?( url)?|location|first name|last name|e-?mail|phone)$/i.test(value)))return value;
   }
  }
  return '';
 }
 // Follow-up pages can replace all contact controls without changing URL.
 function professionalStep(form,usable){
  const prompts=[...form.querySelectorAll('textarea,input[type=text],input[type=url]')].filter(usable).map(contextLabel);
  if(prompts.length<2||!form.querySelector('textarea')||
     ![...form.querySelectorAll('button,input[type=submit]')].some(el=>visible(el)&&/^(next|continue|submit application)$/i.test(clean(el.innerText||el.value))))return false;
  const topics=[/\b(experience|work history|employment history)\b/i,/\b(built|projects?|portfolio|developed)\b/i,
   /\b((?:tech|main|technology) stack|technical skills|coding tools?|programming languages?)\b/i];
  return topics.filter(pattern=>prompts.some(title=>pattern.test(title))).length>=2;
 }
 // Some builders put help in a separate block between the linked title and input.
 function instructions(el){
  const direct=refs(el,'aria-describedby');
  if(direct)return direct;
  const block=el.closest('fieldset,[data-block-type]');
  const help=block?.previousElementSibling;
  const title=document.getElementById(el.getAttribute('aria-labelledby')||'');
  if(!title||!help?.matches('[data-block-type="TEXT"],p,small')||!visible(help)||
    !help.previousElementSibling?.contains(title)||help.querySelector('input,textarea,select,button'))return '';
  return text(help);
 }
 // Hosted questionnaires often have an opaque URL and a bare form.
 // Require independent role and applicant signals before using saved data.
 function applicantStep(form,scope,usable){
  const heading=[...scope.querySelectorAll('h1,[role=heading][aria-level="1"]')].filter(visible);
  if(heading.length!==1||!/\b(engineer|developer|designer|analyst|architect|manager|specialist|consultant|scientist|researcher|intern|director|lead)\b/i.test(text(heading[0])))return false;
  if(![...form.querySelectorAll('button,input[type=submit]')].some(el=>visible(el)&&/^(next|continue|apply|submit application)$/i.test(clean(el.innerText||el.value))))return false;
  const inputs=[...form.querySelectorAll('input')].filter(usable);
  const named=el=>clean(contextLabel(el)||el.placeholder).replace(/\s*\*+$/,'').trim();
  return inputs.some(el=>el.type==='email'&&/^(your )?e-?mail( address)?$/i.test(named(el)))&&
   inputs.some(el=>el.type==='text'&&/^(your )?(full |first )?name$/i.test(named(el)))&&
   inputs.some(el=>['url','text'].includes(el.type)&&/^(your )?(linkedin|github|portfolio)( profile)?( url| link)?$/i.test(named(el)));
 }
 function region(custom,scope=document){
  if(!custom)return document;
  const route=location.pathname+location.hash.split('?')[0];
  const application=/(?:^|[#/._-])(?:apply|application|candidate|careers?|jobs?)(?:$|[#/._-])/i.test(route)||
   [...scope.querySelectorAll('h1,h2,h3,h4,[role=heading]')].some(el=>visible(el)&&/\b(applying for|job application|apply for|candidate information)\b/i.test(text(el)));
  const usable=el=>visible(el)&&!el.matches('[type=hidden],[type=button],[type=submit],[type=search]')&&!el.closest(excluded);
  const forms=[...scope.querySelectorAll(structural)].filter(form=>{
   if(form.closest(excluded)||form.querySelector(unsafe)||form.parentElement?.closest(structural))return false;
   const hint=[form.id,form.className,form.dataset.testid,form.getAttribute('aria-label'),form.getAttribute('action'),
    text(form.querySelector('h1,h2,h3')),text(form.querySelector('button[type=submit]'))].join(' ');
   const count=[...form.querySelectorAll('input,textarea,select')].filter(usable).length;
   const upload=application&&form.querySelector('input[type=file],button[type=button],[data-dropzone],iframe')&&
    /resume|résumé|\bcv\b|curriculum vitae/i.test(form.innerText||'');
   return (count>0||upload)&&!/newsletter|subscribe|sign.?in|log.?in|job.alert|search/i.test(hint)&&
    (/appl(?:y|ication)|candidate|careers?|resume|résumé/i.test(hint)||
     form.querySelector('input[type=file]')&&form.querySelector('input[type=email]')||application&&count>=2||upload||applicantStep(form,scope,usable)||professionalStep(form,usable));
  });
  if(forms.length)return forms.length===1?forms[0]:null;
  const saveChoice=/^apply (?:and save|without saving)$/i;
  if(!application&&![...scope.querySelectorAll('button[type=submit]')].some(el=>visible(el)&&saveChoice.test(clean(el.innerText))))return null;
  // For a form-less application step require a unique bounded container with
  // an application action. Never scan the whole document as the custom form.
  const candidates=new Set();
  for(const action of scope.querySelectorAll('button,a,[role=button],input[type=submit],input[type=button]')){
   if(!visible(action)||action.closest(structural+','+excluded)||
      !/^(continue|next(?: step)?|save and continue|apply(?: now| and save| without saving)?|submit(?: application)?)$/i.test(clean(action.innerText||action.value)))continue;
   for(let node=action.parentElement;node&&node!==document.body;node=node.parentElement){
    if(node.querySelector(unsafe+','+structural))break;
    const inputs=[...node.querySelectorAll('input,textarea,select')].filter(usable);
    if(!inputs.length)continue;
    if(!application&&(!node.querySelector('input[type=file]')||!/(?:resume|résumé|\bcv\b)/i.test(node.innerText)))continue;
    if(inputs.length>=2||node.matches('main,section,[role=main]')||node.querySelector('h1,h2,h3,h4')){
     candidates.add(node);break;
    }
   }
  }
  return candidates.size===1?[...candidates][0]:null;
 }
 // A "tick all that apply" group may mark every native checkbox as required.
 // Only interpret the selection as a group when the instructions say so.
 function multiChoice(info){
  return info.type==='checkbox'&&info.options.length>1&&
   /\b(?:tick|select|choose|check) all (?:that |which )?apply\b/i.test(info.help+' '+info.label);
 }
 function locationPicker(el){
  if(!el.matches('input.location-input'))return null;
  const box=el.closest('.application-field');
  const id=box?.querySelector('input[type=hidden][name=selectedLocation]');
  if(!id||!box.querySelector('.dropdown-results'))return null;
  let selected;
  try{selected=JSON.parse(id.value);}catch{}
  // Parsed text alone, a stale selection and an open search are all incomplete.
  const open=[...box.querySelectorAll('.dropdown-location,.dropdown-loading-results,.dropdown-no-results')].some(visible);
  const committed=!!clean(el.value)&&!open&&!!selected&&clean(selected.name)===clean(el.value)&&
   !/\bcapital region$/i.test(el.value);
  return {box,id,committed};
 }
 const cityName=value=>clean(value).replace(/^greater\s+/i,'').replace(/\s+(?:capital region|metropolitan area|metro area)$/i,'');
 const locationKey=value=>clean(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
 function fields(custom,inventory=false){
  const root=region(custom);
  if(!root)return custom&&resumeScan().fields.length?[]:null;
  const controls=[...root.querySelectorAll('input,textarea,select')].filter(el=>
   visibleControl(el)&&!el.matches('[autocomplete*=password],[autocomplete=one-time-code],[autocomplete^=cc-]')&&!el.matches(':disabled,[readonly],[aria-disabled=true]')&&
   !el.closest('header,nav,footer,[role=search],form:has(input[type=password])'));
  const seen=new Set(), rows=[];
  for(const el of controls){
   if(seen.has(el))continue;
   const type=el.tagName==='SELECT'?el.multiple?'multiple':'select':
    el.tagName==='TEXTAREA'?'textarea':el.type==='tel'&&/\bwhatsapp\b/i.test(contextLabel(el))?'tel':el.getAttribute('role')==='combobox'||el.list?'combobox':el.type;
   if(!['text','email','tel','textarea','number','date','select','multiple','radio','checkbox','combobox','url'].includes(type))continue;
   const implicit=unnamedGroup(el);
   const group=implicit?.row||el.closest('fieldset,[role=group],[role=radiogroup]');
   const legend=implicit?.title||text(group?.querySelector(':scope > legend'))||group&&label(group)||'';
   const check=type==='checkbox'||type==='radio';
   const members=check?controls.filter(x=>x.type===el.type&&x.form===el.form&&
    (el.name&&el.name===x.name||implicit&&group.contains(x)||x===el||type==='checkbox'&&legend&&x.closest('fieldset,[role=group]')===group)):[el];
   members.forEach(x=>seen.add(x));
   const picker=locationPicker(el);
   const occupied=picker?picker.committed:Boolean(check?members.some(x=>x.checked||x.indeterminate):el.tagName==='SELECT'?
    [...el.selectedOptions].some(o=>o.value&&!placeholder(o.text)):clean(el.value))||
    Boolean(type==='combobox'&&el.parentElement?.querySelector('[class*="singleValue"],[class*="multiValue"],[aria-selected=true]'));
   if(occupied&&!inventory)continue;

   const rawTitle=check&&members.length>1?legend:contextLabel(el)||clean(el.placeholder)||
    clean(el.name||el.id||(['tel','email'].includes(type)?type:'')).replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
   const title=rawTitle.replace(/(?:\s*\*+\s*(?:required)?|\s*\(required\))\s*$/i,'').trim();
   if(!title||title.length>500)continue;
   if(!custom&&type==='checkbox'&&/privacy/i.test(title)&&!region(true)?.contains(el))continue;
   const choices=check?members:el.tagName==='SELECT'?[...el.options].filter(o=>!o.matches(':disabled')&&o.value&&!placeholder(o.text)):
    el.list?[...el.list.options]:[];
   const options=choices.map(o=>check?(label(o)||(members.length===1?title:'')):clean(o.text||o.value));
   if(options.length>100||options.some(o=>!o||o.length>180)||new Set(options).size!==options.length)continue;
   if(!ids.has(el))ids.set(el,'f'+ ++serial);
   const phone=el.closest('.iti,.intl-tel-input,[data-phone-input]');
   const flag=phone?.querySelector('.iti__selected-country,.iti__selected-flag,.selected-flag');
   const dialCode=[flag?.title,flag?.getAttribute('aria-label'),phone?.querySelector('.iti__selected-dial-code,.selected-dial-code')?.textContent].join(' ').match(/\+\d{1,4}/)?.[0];
   const info={id:ids.get(el),type,label:title,options,...(picker&&{locationPicker:true}),...(phone&&['tel','text'].includes(type)?{dialCode:dialCode||''}:{}),required:/\*|\(required\)$/i.test(rawTitle)||members.some(x=>x.required||x.getAttribute('aria-required')==='true'),
    placeholder:clean(el.placeholder).slice(0,180),section:legend.slice(0,160),help:instructions(check&&group?group:el).slice(0,400),
    limit:el.maxLength>0?Math.min(4000,el.maxLength):4000,min:el.min||'',max:el.max||''};
   if(inventory&&occupied){
    const matches=checks.get(el)?.();
    rows.push({info:{id:info.id,label:title,required:info.required,occupied:true,...(matches!==undefined&&{matches}),
     valid:members.every(x=>(x.validity.valid||multiChoice(info)&&x.validity.valueMissing&&members.some(m=>m.checked))&&x.getAttribute('aria-invalid')!=='true')}});
   }else rows.push({el,info,choices,check});
  }
  return rows;
 }
 async function fill(custom,field,values,track=false,geo=null){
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
    if(!node||!visibleControl(node)||node.checked||node.disabled||
       (label(node)||(choices.length===1?info.label:''))!==info.options[choices.indexOf(node)])return false;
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
   const picker=locationPicker(el);
   const before=el.value;
   const city=cityName((geo?.city||value).split(',')[0]);
   if(before&&(!picker||picker.committed||![cityName(before.split(',')[0]),before].some(v=>
     [city,value].some(w=>locationKey(v)===locationKey(w)))))return false;
   el.focus();
   if(el.value!==before||!el.isConnected)return false;
   let retained=before;
   if(picker){
    const {box:locationBox,id:locationId}=picker;
    const key=locationKey;
    const countries=[geo?.country,...(geo?.codes||[])].filter(Boolean).map(key);
    const parts=value.split(',').slice(1).map(key).filter(p=>p&&!countries.includes(p));
    const start=revision;
    let match;
    for(const query of new Set([city,value])){
     if(!city||!query||!el.isConnected||el.value!==retained||start!==revision||document.activeElement!==el)return false;
     set(query);emit();retained=query;
     el.dispatchEvent(new KeyboardEvent('keydown',{key:query.at(-1),bubbles:true}));
     for(let i=0;i<35;i++){
      await wait(100);
      if(start!==revision||!el.isConnected||el.value!==query||document.activeElement!==el)return false;
      if(i<5)continue;
      const options=[...locationBox.querySelectorAll('.dropdown-results .dropdown-location')].filter(visible);
      match=options.find(node=>{
       const names=node.textContent.split(',').map(key);
       return key(city)===names[0]&&parts.every(p=>names.includes(p))&&
        (!countries.length||countries.includes(names.at(-1)));
      });
      if(match||options.length||[...locationBox.querySelectorAll('.dropdown-no-results')].some(visible))break;
     }
     if(match)break;
    }
    if(!match){
     el.blur();
     if(before&&!el.value)set(before);
     return false;
    }
    retained=match.textContent;
    match.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,cancelable:true}));
    if(!locationId.value||el.value!==retained)return false;
   }else{
    retained=value;
    set(value);emit();
   }
   if(!picker&&info.type==='combobox'&&!el.list){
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
   verify=()=>info.dialCode!==undefined||info.type==='tel'&&/\bwhatsapp\b/i.test(info.label)?el.value.replace(/[^0-9]/g,'')===value.replace(/[^0-9]/g,''):el.value===retained&&(!picker||locationPicker(el)?.committed);
  }
  await wait(180);
  const accepted=()=>el.isConnected&&verify()&&(el.validity.valid||multiChoice(info)&&el.validity.valueMissing)&&el.getAttribute('aria-invalid')!=='true';
  if(track)checks.set(el,accepted);
  return accepted();
 }
 const {resumeScan,discoverResume,attachResume}=globalThis.einerResumeControls({
  region,visible,text,label,clean,wait,revision:()=>revision,excluded,unsafe,structural
 });
 // Only direct, visible HTTPS application frames. Ignore social widgets and challenges.
 function applicationFrames(){
  if(window!==top||location.protocol!=='https:')return [];
  const frames=[...document.querySelectorAll('iframe[src]')];
  const links=[];
  for(const frame of frames){
   if(!visible(frame)||frame.hasAttribute('srcdoc'))continue;
   const rect=frame.getBoundingClientRect();
   if(rect.width<150||rect.height<100)continue;
   let url;
   try{url=new URL(frame.src);}catch{continue;}
   if(url.protocol!=='https:'||url.username||url.password||url.origin===location.origin)continue;
   if(/captcha|social|analytics|advert|tracking|login|sign-in/i.test(url.hostname+url.pathname+' '+frame.title))continue;
   const path=location.pathname.split('/').filter(Boolean);
   if(/^(www\.)?comeet\.com$/.test(location.hostname)){
    if(path[0]!=='jobs'||path.length!==5||url.hostname!=='www.comeet.co'||
       url.pathname.replace(/\/$/,'')!=='/jobs/'+path[2]+'/'+path[4]+'/apply')continue;
   }else if(!/(?:^|\/)(?:apply|application|job[-_]application)(?:\/|$)/i.test(url.pathname)&&
     !/job application|apply for (?:this )?(?:job|position)|application form/i.test(frame.title))continue;
   if(frames.filter(item=>item.src===frame.src).length!==1)return [frame.src,frame.src];
   links.push(frame.src);
  }
  return links;
 }
 globalThis.einerControls={version:17,applicationFrames,
  // Bind platform rows to the exact control, even for repeated question text.
  targets:()=>new Map(fields(false).map(({el,info})=>[el,{id:info.id,label:info.label,type:info.type}])),
  resumeScan,discoverResume,attachResume,revision:()=>revision,scan:(custom,inventory)=>fields(custom,inventory)?.map(row=>row.info)??null,fill};
})();
