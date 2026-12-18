// Shared by permission preflight, Apply and the final attachment check.
// Discovery is read-only except for discoverResume, called on explicit Apply.
globalThis.einerResumeControls=({region,visible,text,label,clean,wait,revision,excluded,unsafe,structural})=>{
 const ids=new WeakMap();
 let serial=0;
 const identify=node=>{
  if(!ids.has(node))ids.set(node,'cv'+ ++serial);
  return ids.get(node);
 };
 const words=value=>clean(value).normalize('NFD').replace(/\p{M}/gu,'').replace(/([a-z])([A-Z])/g,'$1 $2').replace(/[_-]/g,' ');
 const resume=s=>/\b(resume|cv|curriculum vitae)\b/i.test(words(s));
 const unrelated=s=>/cover|portfolio|photo|supporting|additional|other document|transcript|certificat|passport|reference letter|avatar|headshot/i.test(words(s));
 const trigger='button[type=button],[role=button]';
 const drop='[data-dropzone],.dropzone,.dz-clickable,[data-testid*="dropzone" i]';
 const captions='label,legend,span[id$="-label"],[data-slot=field-label],.control-label,h3,h4,[role=heading]';
 const hint=el=>[el.id,el.getAttribute('name'),el.getAttribute('data-testid'),el.getAttribute('data-field'),el.title].filter(Boolean).join(' ');
 const action=el=>clean(label(el)||text(el)||el.title);
 const pickerButton=el=>visible(el)&&/\b(upload|attach|choose|select|browse|replace|remove)\b/i.test(action(el));
 const acceptsPDF=el=>!el.accept||el.accept.split(',').some(t=>/^(?:\.pdf|application\/(?:pdf|\*)|\*\/\*)$/i.test(t.trim()));
 const leverBox=el=>/^(?:jobs|jobs\.eu)\.lever\.co$/.test(location.hostname)&&el.id==='resume-upload-input'?
  el.closest('.application-field'):null;
 // Lever toggles display immediately while its status animations can still be transparent.
 const shown=(box,selector)=>[...box.querySelectorAll(selector)].some(node=>
  node.getClientRects().length&&!node.hidden&&getComputedStyle(node).visibility!=='hidden');
 const uploading=box=>[...box.querySelectorAll('[role=status],[aria-live]')].some(node=>
  visible(node)&&/^(?:uploading|processing|scanning|sending)\b/i.test(clean(node.innerText)));
 const busy=box=>uploading(box)||!!box.closest?.('[aria-busy=true]')||!!box.querySelector('.dz-processing:not(.dz-complete)')||
  [...box.querySelectorAll('[role=progressbar],[aria-busy=true]')].some(visible);
 const failed=box=>[...box.querySelectorAll('.dz-error,[data-upload-error=true],[aria-invalid=true]')].some(visible);
 const existing=box=>!!box.querySelector('.dz-success,[data-upload-complete=true]')||
  /\S+\.(pdf|docx?|rtf|odt)\b/i.test(box.innerText||'')||
  [...box.querySelectorAll('button,[role=button]')].some(el=>visible(el)&&/^(remove|delete|replace|clear)\b/i.test(action(el)));
 const limit=box=>{
  const m=box.innerText?.match(/(\d+(?:\.\d+)?)\s*(MB|KB)\b/i);
  return m?Number(m[1])*(m[2].toUpperCase()==='KB'?1024:1024*1024):5*1024*1024;
 };
 // Only traverse open roots and readable, visible frames. Never guess among
 // independent application forms or use controls in an unrelated nested form.
 function scopes(){
  const top=region(true);
  const result=[];
  function visit(root,embedded,depth){
   if(depth>5)return;
   if(embedded&&root.querySelector(unsafe))return;
   result.push(root);
   for(const host of root.querySelectorAll('*')){
    const subtree=host.shadowRoot||(host.localName==='iframe'&&host.contentDocument);
    if(!subtree||host.closest(excluded)||!visible(host))continue;
    const nested=region(true,subtree);
    if(nested)visit(nested,true,depth+1);
    else if(!subtree.querySelector(structural))visit(subtree,true,depth+1);
   }
  }
  if(top)visit(top,false,0);
  else if(/(?:^|[/#])(?:jobs?|apply|careers?|application|candidate)(?:[/#]|$)/i.test(location.pathname+location.hash)&&
    !document.querySelector(':is('+structural+'):has(input[type=file])')&&!document.querySelector(unsafe)){
   // Pages built entirely in a web component or embedded application.
   for(const host of document.querySelectorAll('main *,[role=main] *,body > *')){
    const root=host.shadowRoot||(host.localName==='iframe'&&host.contentDocument);
    if(!root||!visible(host)||host.closest(excluded+','+structural))continue;
    const form=region(true,root);
    if(form)visit(form,true,0);
   }
  }
  return result;
 }
 function groupFor(el,root){
  let box=el.parentElement;
  for(let node=box;node&&node!==root&&!node.matches('form,body,html');node=node.parentElement){
   if(node.querySelectorAll('input:not([type=hidden]),textarea,select').length>1)break;
   if(node.firstElementChild?.matches('span')&&resume(text(node.firstElementChild))&&visible(node.firstElementChild))return node;
   if(node.matches('[data-slot=field],[role=group],fieldset,.form-group')||
      [...node.querySelectorAll(captions)].some(c=>visible(c)&&resume(text(c))))return node;
  }
  return box;
 }
 function candidates(root){
  const rows=[],used=new Set();
  const inputs=new Set(root.querySelectorAll('input[type=file]'));
  if(root.localName==='form')for(const el of root.elements)if(el.type==='file')inputs.add(el);
  const controls=[...root.querySelectorAll(trigger+',label[for],'+drop)].filter(visible);
  const links=new Map();
  for(const control of controls){
   const key=control.htmlFor||control.getAttribute('aria-controls')||control.getAttribute('data-target')?.replace(/^#/,'');
   if(!key)continue;
   const input=control.getRootNode().getElementById(key);
   if(input?.type!=='file'||input.form&&input.form!==root||input.closest(excluded))continue;
   inputs.add(input);links.set(input,control);
  }
  for(const el of inputs){
   if(!root.contains(el)&&!links.has(el))continue;
   if(el.closest(excluded)||el.form&&el.form!==root&&!root.contains(el.form))continue;
   const linked=links.get(el)||[...el.labels].find(visible);
   const area=el.closest('[role=presentation][tabindex]');
   const zone=el.closest(drop+',label,[role=button]')||
    (area&&/upload|drag and drop/i.test(area.innerText)?area:null);
   const box=groupFor(root.contains(el)?el:linked,root)||root.host;
   if(!box?.isConnected)continue;
   const buttons=controls.filter(b=>box.contains(b)&&pickerButton(b));
   const button=buttons.length===1?buttons[0]:null;
   const single=box.querySelectorAll('input:not([type=hidden]),textarea,select').length<=1;
   const context=single?[...box.querySelectorAll(captions+',:scope > span:first-child')].filter(n=>visible(n)&&(!n.htmlFor||n.control===el)).map(text):[];
   const described=clean(el.getAttribute('aria-describedby')).split(' ').filter(Boolean).map(id=>text(el.getRootNode().getElementById(id)));
   const own=[label(el),linked&&action(linked),...described,hint(el)];
   const nearby=[...context,zone&&action(zone),single&&button&&action(button),single&&hint(box)];
   // Some renderers add the input directly under the form, away from
   // the one visible upload button. Do not infer a link across multiple files.
   if(!linked&&!zone&&!single&&inputs.size===1&&button)nearby.push(action(button));
   const title=[...own,...nearby].find(v=>v&&resume(v));
   if(!title||unrelated([...own,...nearby].join(' ')))continue;
   // After selection some forms replace the only chooser with a progress
   // message, then both Replace and Remove. Keep tracking that same field.
   const preview=single&&context.some(resume)&&(busy(box)||existing(box));
   if(!visible(el)&&!linked&&!preview&&!(zone&&visible(zone))&&!(button&&(single||inputs.size===1)))continue;
   for(const node of controls)if(node===linked||node===button||single&&box.contains(node)||node.contains(el))used.add(node);
   const reason=!acceptsPDF(el)?'This résumé field does not accept PDF.':
    el.matches(':disabled,[aria-disabled=true]')||button?.matches(':disabled,[aria-disabled=true]')?'The résumé picker is disabled.':'';
   rows.push(make(el,box,title,'file',reason));
  }
  for(const node of controls){
   if(used.has(node)||node.closest('a,[inert]')||node.querySelector('input[type=file]'))continue;
   const box=groupFor(node,root)||node;
   if(box.querySelector('input[type=file]'))continue;
   const name=action(node);
   const adjacent=box!==root&&box.querySelectorAll(trigger).length<=1?
    [...box.querySelectorAll(captions)].filter(visible).map(text).join(' '):'';
   const title=[name,adjacent,hint(node)].find(resume);
   if(!title||unrelated([name,adjacent,hint(node)].join(' ')))continue;
   if(node.matches(drop)&&/drop/i.test(name+' '+node.innerText)&&!node.matches('[aria-disabled=true],:disabled')){
    rows.push(make(node,node,title,'drop',''));
   }else if(node.matches(trigger)&&pickerButton(node)&&!node.closest(drop)){
    const expandable=node.matches('button[type=button]:enabled')&&
     !node.matches('[aria-disabled=true],[aria-expanded=true],[formaction],[aria-haspopup]')&&
     !/remove|delete|replace|clear|submit|send|drive|dropbox|download|sign in/i.test(name);
    rows.push(make(node,box,title,expandable?'reveal':'manual','Open the résumé picker and press Apply again.'));
   }
  }
  return rows;
 }
 function make(el,box,title,kind,reason){
  const lever=leverBox(el);
  const parsing=lever&&shown(lever,'.resume-upload-working');
  const stored=lever?!!el.files?.length&&!parsing:!busy(box)&&(!!el.files?.length||existing(box));
  if(parsing)reason='Lever is parsing your résumé. Wait for it to finish.';
  if(!reason&&busy(box))reason='Résumé upload in progress. Check the page before retrying.';
  const info={id:identify(el),label:clean(title).replace(/\s*\*\s*required$/i,''),required:!!el.required||title.includes('*')||el.getAttribute('aria-required')==='true',
   accept:el.accept||'',existing:stored,max:limit(box),ready:!stored&&!reason,reason};
  return {el,box,info,kind};
 }
 function resumeTargets(){
  if(window.parent!==window.top||location.protocol!=='https:')return [];
  return scopes().flatMap(candidates);
 }
 function resumeScan(){
  const fields=resumeTargets().map(r=>r.info);
  return {url:location.href,documentKey:String(revision()),fields,attached:fields.some(f=>f.existing)};
 }
 async function discoverResume(){
  const start=location.href,key=revision();
  const rows=resumeTargets();
  const row=rows[0];
  if(rows.length===1&&row.kind==='reveal'&&!row.info.existing&&!busy(row.box)){
   row.el.click();
   for(let i=0;i<15;i++){
    await wait(100);
    if(start!==location.href||key!==revision())return null;
    if(resumeTargets().some(item=>item.kind==='file'))break;
   }
  }
  return resumeScan();
 }
 async function attachResume({url,documentKey,id,file}){
  const rows=resumeTargets(),row=rows[0];
  if(url!==location.href||documentKey!==String(revision())||rows.length!==1||row.info.id!==id||!row.info.ready)
   throw Error('Résumé field changed. Check the application before retrying.');
  if(file?.mimeType!=='application/pdf'||!file.name?.toLowerCase().endsWith('.pdf')||file.size!==atob(file.base64).length)
   throw Error('Invalid résumé PDF.');
  if(file.size>row.info.max)throw Error('The PDF exceeds the upload limit.');
  const transfer=new DataTransfer();
  const upload=new File([Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0))],file.name,{type:'application/pdf'});
  transfer.items.add(upload);
  let managed=!!row.box.querySelector('.dz-message,[data-upload-preview]');
  if(row.kind==='drop'){
   for(const name of ['dragenter','dragover','drop']){
    if(!row.el.isConnected||location.href!==url||String(revision())!==documentKey)throw Error('The résumé drop zone changed.');
    row.el.dispatchEvent(new DragEvent(name,{bubbles:true,composed:true,cancelable:true,dataTransfer:transfer}));
   }
  }else{
   row.el.files=transfer.files;
   for(const name of ['input','change'])row.el.dispatchEvent(new Event(name,{bubbles:true,composed:true}));
  }
  const lever=leverBox(row.el);
  if(lever){
   for(let poll=0;poll<120;poll++){
    await wait(250);
    if(url!==location.href||documentKey!==String(revision())||!row.el.isConnected||row.el.files[0]!==upload)
     throw Error('Lever did not retain the PDF. Check the résumé field and retry.');
    if(shown(lever,'.resume-upload-oversize'))throw Error('Lever rejected the PDF size. Choose a smaller résumé.');
    if(shown(lever,'.resume-upload-working'))continue;
    const name=lever.querySelector('.has-file .filename');
    if(!name||!visible(name)||name.textContent!==file.name)continue;
    if(shown(lever,'.resume-upload-success'))return {status:'parsed'};
    if(shown(lever,'.resume-upload-failure'))return {status:'unparsed'};
    if(poll>=5&&!lever.querySelector('.resume-upload-working'))return {status:'attached'};
   }
   throw Error('Lever has not confirmed the résumé. Check the file on the page.');
  }
  for(let poll=0;poll<(managed?180:60);poll++){
   await wait(250);
   if(url!==location.href||documentKey!==String(revision())||!row.box.isConnected)break;
   if(row.el.getAttribute('aria-invalid')==='true'||failed(row.box))break;
   if(row.box.matches('[data-invalid]:not([data-invalid=false])')||row.box.querySelector('[data-invalid]:not([data-invalid=false])'))
    throw Error('The page rejected the résumé. Check its upload message and retry.');
   if(busy(row.box)){managed=true;continue;}
   const preview=[...row.box.querySelectorAll('[data-dz-name],[data-upload-preview],.file-name,[data-filename],span,p,a')]
    .some(node=>{
     if(!visible(node))return false;
     const name=clean(node.innerText);
     if(name===file.name)return true;
     // Some widgets append the file size to the filename once upload completes.
     return name.startsWith(file.name)&&/^\s*(?:[·—-]\s*)?\(?[\d.,]+\s*(?:bytes|[km]i?b)\)?$/i.test(name.slice(file.name.length))&&
      [...row.box.querySelectorAll(trigger)].some(b=>visible(b)&&/^(remove|replace)\b/i.test(action(b)));
    });
   const completed=row.box.querySelector('.dz-success,[data-upload-complete=true]')||
    [...row.box.querySelectorAll('input[name*=url]:enabled')].some(input=>input.value);
   if(preview&&(completed||!row.box.querySelector('.dz-message')))return {status:'attached'};
   if(row.kind==='file'&&!managed&&poll>=1&&row.el.isConnected&&row.el.validity.valid&&row.el.files[0]===upload)return {status:'selected'};
  }
  throw Error('Check the résumé on the page. Could not verify selection.');
 }
 return {resumeScan,discoverResume,attachResume};
};
