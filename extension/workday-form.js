// Page operations for Workday's account screen and application steps.
// Injected into the top document of *.myworkdayjobs.com only.
(() => {
 if(globalThis.einerWorkdayForm)return;
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const clean=text=>(text||'').replace(/\s+/g,' ').trim();
 const plain=text=>clean(text).toLowerCase().replace(/[’]/g,"'").replace(/\s*\*+$/,'');
 const visible=el=>!!el&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&!el.closest('[hidden],[inert]');
 const all=(selector,root=document)=>[...root.querySelectorAll(selector)];
 const shown=(selector,root)=>all(selector,root).filter(visible);
 const nextSelector='[data-automation-id="pageFooterNextButton"],[data-automation-id="bottom-navigation-next-button"]';

 // With a browser-input token, the pointer and keyboard act as they would for a
 // person. Without one (the tab is in the background) controls are set directly.
 let token=null;
 const use=value=>{token=value;return true;};
 async function input(action,details={}){
  const response=await chrome.runtime.sendMessage({type:'einer-input',token,action,...details});
  if(!response?.ok)throw Error(response?.error||'Browser input stopped.');
  return response;
 }
 function targetPoint(el){
  const r=el.getBoundingClientRect();
  let left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
  for(let parent=el.parentElement;parent;parent=parent.parentElement){
   const css=getComputedStyle(parent),box=parent.getBoundingClientRect();
   if(/auto|scroll|hidden|clip/.test(css.overflowY)){top=Math.max(top,box.top);bottom=Math.min(bottom,box.bottom);}
  }
  if(right-left<2||bottom-top<2)return null;
  const x=(left+right)/2,y=(top+bottom)/2,hit=document.elementFromPoint(x,y);
  return hit&&(el===hit||el.contains(hit))?{x,y,width:right-left,height:bottom-top}:null;
 }
 // Wheel steps, so the browser chooses which container scrolls.
 async function reveal(el){
  let previous='',stalled=0;
  for(let i=0;i<60&&el.isConnected;i++){
   const point=targetPoint(el);if(point)return point;
   const r=el.getBoundingClientRect();
   let area={left:0,top:0,right:innerWidth,bottom:innerHeight};
   for(let parent=el.parentElement;parent;parent=parent.parentElement){
    if(/auto|scroll/.test(getComputedStyle(parent).overflowY)&&parent.scrollHeight>parent.clientHeight+2){
     const box=parent.getBoundingClientRect();
     area={left:Math.max(0,box.left),top:Math.max(0,box.top),right:Math.min(innerWidth,box.right),bottom:Math.min(innerHeight,box.bottom)};break;
    }
   }
   const position=r.top+':'+r.bottom;stalled=position===previous?stalled+1:0;previous=position;
   const delta=r.top<area.top+20?Math.max(-360,r.top-area.top-80):Math.min(360,r.bottom-area.bottom+80);
   if(stalled>3||Math.abs(delta)<1)return null;
   await input('wheel',{x:(area.left+area.right)/2,y:(area.top+area.bottom)/2,deltaY:delta,viewport:{width:innerWidth,height:innerHeight}});
   await wait(80);
  }
  return null;
 }
 async function click(el){
  if(token){
   let pressed=false;
   try{
    for(let attempt=0;attempt<3;attempt++){
     const point=await reveal(el);if(!point)break;
     const aim=await input('aim',point);
     const hit=document.elementFromPoint(aim.x,aim.y);
     if(!hit||!(hit===el||el.contains(hit)))continue;
     const obstacles=shown('button,a[href],[role="button"]').filter(node=>!node.contains(el)&&!el.contains(node)).slice(0,40)
      .map(node=>{const box=node.getBoundingClientRect();return {left:box.left,top:box.top,right:box.right,bottom:box.bottom};});
     const target={x:aim.x,y:aim.y,width:Math.min(point.width,point.height),viewport:{width:innerWidth,height:innerHeight},obstacles};
     await input('move',target);
     const landed=document.elementFromPoint(aim.x,aim.y);
     if(!landed||!(landed===el||el.contains(landed)))continue;
     pressed=true;
     await input('click',target);return;
    }
   }catch{
    // Never repeat a click that may already have landed.
    token=null;if(pressed)return;
   }
  }
  el.click();
 }
 // Click a control that workday.js marked, or one found by selector.
 async function tap(selector='[data-einer-tap]'){
  const found=document.querySelector(selector);
  if(!found)return false;
  found.removeAttribute('data-einer-tap');
  await click(visible(found)?found:[...found.labels||[]].find(visible)||found);
  return true;
 }
 async function key(el,name,code){
  if(token){try{await input('key',{key:name});return;}catch{token=null;}}
  for(const type of ['keydown','keyup'])el.dispatchEvent(new KeyboardEvent(type,{key:name,code:name,keyCode:code,which:code,bubbles:true}));
 }
 // Typing goes in short stretches so focus is checked between them; slips are
 // only made in plain text boxes, never in masked or searching ones.
 function typingChunks(value){
  const rest=[...value],chunks=[];
  while(rest.length){let size=Math.min(rest.length,12);const space=rest.slice(0,size).lastIndexOf(' ');if(rest.length>size&&space>4)size=space+1;chunks.push(rest.splice(0,size).join(''));}
  return chunks;
 }
 const canSlip=el=>(el.tagName==='TEXTAREA'||el.matches('input:not([type]),input[type="text"],input[type="email"],input[type="url"],input[type="search"],input[type="password"]'))&&!el.getAttribute('aria-autocomplete')&&el.getAttribute('role')!=='combobox'&&!/^(numeric|tel|decimal)$/.test(el.inputMode);
 async function write(el,value){
  if(token){
   try{
    await click(el);
    if(token&&document.activeElement===el){
     if(el.value){await input('key',{key:'SelectAll'});await input('key',{key:'Backspace'});}
     if(value.length>120||/[\r\n]/.test(value))await input('insert',{text:value});
     else for(const text of typingChunks(value)){
      if(document.activeElement!==el)throw Error('Focus moved.');
      await input('type',{text,slips:canSlip(el)});
     }
     if(el.value===value)return;
    }
   }catch{token=null;}
  }
  setValue(el,value);
 }

 async function press(label){
  const want=plain(label),area=accountArea();
  if(want==='create account'&&shown('[data-automation-id="createAccountSubmitButton"]',area).some(el=>el.matches(':disabled,[aria-disabled="true"]')))return false;
  // Workday lays a click filter over its submit buttons; the filter is the real target.
  const target=shown('[data-automation-id="click_filter"]',area).find(el=>plain(el.getAttribute('aria-label'))===want)||
   shown('button,[role="button"],a',area).find(el=>plain(el.innerText)===want&&!el.disabled);
  if(!target)return false;
  await click(target);return true;
 }

 // Workday can keep the completed import mounted behind the account dialog.
 function accountArea(){
  const dialogs=shown('dialog[open],[role="dialog"]').filter(el=>
   shown('input[type="password"]',el).length||shown('button,a,[role="button"],[role="link"]',el)
    .some(control=>/^(sign in with e-?mail( address)?|create account)$/.test(plain(control.innerText||control.getAttribute('aria-label')))));
  return dialogs.at(-1)||document;
 }

 // Which screen is this? Read-only.
 function gate(){
  const passwords=shown('input[type="password"]',accountArea());
  if(passwords.length>=2)return shown('[data-automation-id="errorMessage"],[role="alert"]').some(el=>/already (exists|in use|registered)/i.test(el.innerText))?'exists':'register';
  // The same autofill URL can mount registration over a still-visible upload.
  // Wait for both password inputs before treating a partial form as sign-in.
  const creating=shown('h1,h2,h3,[role="heading"],[data-automation-id="createAccountSubmitButton"]').some(el=>
   !el.closest('a,[role="link"]')&&plain(el.innerText)==='create account');
  if(creating&&!shown('[data-automation-id="createAccountLink"]').length)return 'mounting';
  if(!passwords.length&&shown('[data-automation-id="applyManually"]').length)return 'other';
  const text=clean(document.body?.innerText);
  if(/verify your (account|email)|verification (email|link) (has been )?sent|sent (you )?(an? )?(account )?verification|check your email to (verify|activate)/i.test(text))return 'verify';
  if(passwords.length===1)return 'signin';
  if(accountArea()!==document||shown('[data-automation-id="createAccountLink"]').length||
     shown('button,a,[role="button"]').some(el=>/^sign in with e-?mail( address)?$/.test(plain(el.innerText))))return 'other';
  if(importArea())return 'import';
  if(shown('[data-automation-id="applicationForm"][aria-busy="true"]').length)return 'mounting';
  // The account screens have a progress bar too, so only the step footer counts.
  if(shown(nextSelector).length)return 'application';
  // A posting can thank candidates in its description before they even apply.
  if(!shown('[data-automation-id="jobPostingApplyButton"]').length&&sent())return 'submitted';
  return 'other';
 }

 function setValue(el,value){
  el.focus();
  const prototype=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype,'value').set.call(el,value);
  el.dispatchEvent(new Event('input',{bubbles:true}));
  el.dispatchEvent(new Event('change',{bubbles:true}));
  el.blur();
 }

 async function signIn(email,password){
  const passwords=shown('input[type="password"]',accountArea());
  if(passwords.length!==1)return false;
  const area=passwords[0].closest('form,[role="dialog"]')||document;
  const emails=shown('input[type="email"],input[autocomplete="email"],input[data-automation-id="email"]',area);
  if(emails.length!==1)return false;
  if(emails[0].value&&plain(emails[0].value)!==plain(email))return false;
  if(emails[0].value!==email)await write(emails[0],email);
  if(passwords[0].value!==password)await write(passwords[0],password);
  await wait(200);
  return press('sign in');
 }

 // Privacy validation can replace controls as the user moves between fields.
 // Resolve the current form each time and never write into locked inputs.
 function registrationFields(){
  const passwords=shown('input[type="password"]',accountArea());
  if(passwords.length!==2)return null;
  const area=passwords[0].closest('form,[role="dialog"]')||document;
  if(!area.contains(passwords[1]))return null;
  const emails=shown('input[type="email"],input[autocomplete="email"],input[data-automation-id="email"],input[data-automation-id="emailAddress"],input[data-automation-id="emailInput"],input[name="email" i]',area);
  if(!emails.length){
   const labeled=shown('input[type="text"],input:not([type])',area).filter(el=>{
    const refs=(el.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent);
    const names=[el.getAttribute('aria-label'),...refs,...[...el.labels||[]].map(label=>label.textContent)];
    return names.some(name=>/^e-?mail( address)?$/.test(plain(name)));
   });
   emails.push(...labeled);
  }
  return emails.length===1?[emails[0],...passwords]:null;
 }
 async function register(email,password){
  if(!email||!password)return false;
  const matches=(field,i)=>i?field.value===password:plain(field.value)===plain(email);
  const fields=await waitFor(registrationFields);
  if(!fields||fields.some((el,i)=>el.value&&!matches(el,i)||i&&el.maxLength>=0&&el.maxLength<password.length))return false;
  for(const [i,value] of [email,password,password].entries()){
   const field=(await waitFor(registrationFields))?.[i];
   if(!field)return false;
   if(matches(field,i))continue;
   if(field.value||field.readOnly||field.matches(':disabled,[aria-disabled="true"]'))return false;
   await write(field,value);
  }
  await wait(250);
  return !!registrationFields()?.every((el,i)=>matches(el,i)&&el.getAttribute('aria-invalid')!=='true');
 }

 // Boxes on the registration form, for the worker to decide which to accept.
 function boxes(){
  const area=registrationFields()?.[0].closest('[role="dialog"]')||document;
  return all('input[type="checkbox"],[role="checkbox"]',area).filter(box=>visible(box)||[...box.labels||[]].some(visible)).map((box,index)=>{
   box.dataset.einerBox=String(index);
   const named=(box.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)).filter(Boolean);
   return {id:String(index),label:clean([...box.labels||[],...named].map(el=>el.textContent).join(' '))||clean(box.getAttribute('aria-label')),
    checked:box.matches('input')?box.checked:box.getAttribute('aria-checked')==='true',
    required:box.required||box.getAttribute('aria-required')==='true'};
  });
 }

 // ---- application steps ----
 const sectionKind=text=>{
  const match=plain(text).match(/^(work experience|education|languages?|websites?)(?: (\d+))?$/);
  return match&&{section:match[1]==='work experience'?'work':match[1]==='education'?'education':match[1].startsWith('language')?'language':'website',number:Number(match[2]||0)};
 };
 function headingOf(node){
  const ids=(node.getAttribute('aria-labelledby')||'').split(/\s+/).filter(Boolean);
  const labelled=ids.map(id=>document.getElementById(id)?.textContent).join(' ');
  if(clean(labelled))return labelled;
  return node.querySelector(':scope > h2,:scope > h3,:scope > h4,:scope > h5,:scope > div > h2,:scope > div > h3,:scope > div > h4,:scope > div > h5')?.textContent||'';
 }
 function sectionOf(el){
  for(let node=el.parentElement;node&&node!==document.body;node=node.parentElement){
   const found=sectionKind(headingOf(node));
   if(found)return {section:found.section,index:Math.max(0,found.number-1)};
  }
  return {section:'',index:0};
 }

 function containers(){
  const fields=shown('[data-automation-id^="formField-"]');
  return fields.filter(el=>!fields.some(other=>other!==el&&el.contains(other)));
 }
 function describe(box){
  const file=box.querySelector('input[type="file"]');
  if(file)return {type:'file',control:file};
  const nativeDate=shown('input[type="date"]',box)[0];
  if(nativeDate)return {type:'date',control:nativeDate,dates:[nativeDate]};
  const dates=all('input[data-automation-id^="dateSection"]',box);
  if(dates.length)return {type:'date',control:dates[0],dates};
  const multi=box.querySelector('[data-automation-id="multiSelectContainer"]');
  if(multi||box.querySelector('input[data-automation-id="searchBox"]'))
   return {type:'search',control:box.querySelector('input'),multi:multi||box};
  const list=box.querySelector('button[aria-haspopup="listbox"]');
  if(list)return {type:'dropdown',control:list};
  const radios=all('input[type="radio"]',box);
  if(radios.length)return {type:'radio',control:radios[0],radios};
  const check=box.querySelector('input[type="checkbox"]');
  if(check)return {type:'checkbox',control:check};
  const text=shown('textarea,input:not([type]),input[type="text"],input[type="email"],input[type="tel"],input[type="number"],input[type="url"]',box)[0];
  return text?{type:'text',control:text}:null;
 }
 function labelOf(box,info){
  const node=box.querySelector('legend')||box.querySelector('label');
  let label=clean(node?.textContent)||clean(info.control.getAttribute('aria-label'));
  // A lone checkbox is often labelled by the statement beside it.
  if(!label&&info.type==='checkbox')label=clean([...info.control.labels||[]].map(el=>el.textContent).join(' '));
  return label;
 }
 // Workday restores uploads as page content after a reload. The native
 // file input can be empty even while a saved document is displayed.
 function savedUpload(box){
  if(shown('[data-automation-id="file-upload-successful"],[data-automation-id="file-upload-item-name"]',box).length)return true;
  return shown('a,button,span,div,[data-automation-id*="file" i]',box).some(el=>{
   const name=clean(el.innerText||el.getAttribute('aria-label'));
   return /^.{1,250}\.(?:pdf|docx?|rtf|txt)$/i.test(name)&&!/(?:accepted|supported|allowed|file types?|extensions?)\b/i.test(name);
  });
 }
 const resumeKeys=new WeakMap();
 function resumeTarget(){
  const candidates=containers().filter(box=>{
   const file=box.querySelector('input[type=file]');
   if(!file)return false;
   const label=labelOf(box,{control:file});
   const refs=(file.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent);
   const names=[label,file.getAttribute('aria-label'),...refs,box.querySelector('h2,h3,h4')?.textContent,
    box.dataset.automationId.slice('formField-'.length),file.id,file.name]
    .filter(Boolean).map(name=>plain(name).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[_-]/g,' '));
   if(names.some(name=>/additional|supplement|cover\s*letter|portfolio|other document|supporting document/.test(name)))return false;
   return names.some(name=>/^(?:upload\s*)?(?:your )?(?:resume(?:\s*(?:\/|or)\s*cv)?|cv(?:\s*(?:\/|or)\s*resume)?|curriculum vitae)(?:\s*(?:upload|file))?(?:\s*\((?:required|optional)\))?[:*\s]*$/.test(name));
  });
  if(candidates.length!==1)return null;
  const [box]=candidates,inputs=all('input[type=file]',box);
  if(inputs.length!==1||inputs[0].matches(':disabled,[aria-disabled="true"]')||inputs[0].files.length||savedUpload(box))return null;
  if(box.matches('[aria-busy="true"]')||shown('[role="progressbar"],[aria-busy="true"],[data-automation-id="file-upload-progress"]',box).length)return null;
  if(!resumeKeys.has(inputs[0]))resumeKeys.set(inputs[0],crypto.randomUUID());
  return {control:inputs[0],box,key:resumeKeys.get(inputs[0])};
 }
 function valueOf(info){
  const {type,control}=info;
  if(type==='text')return clean(control.value);
  if(type==='date')return info.dates.every(el=>el.value)?info.dates.map(el=>el.value).join('/'):'';
  if(type==='checkbox')return control.checked?'Yes':'';
  if(type==='radio'){const on=info.radios.find(el=>el.checked);return on?clean(on.labels?.[0]?.textContent)||on.value:'';}
  if(type==='dropdown'){const text=clean(control.innerText);return /^(select one|select|choose one)?$/i.test(text)?'':text;}
  if(type==='search')return shown('[data-automation-id="selectedItem"]',info.multi).map(el=>clean(el.innerText)).join(', ');
  const box=control.closest('[data-automation-id^="formField-"]');
  return control.files?.length||savedUpload(box)?'attached':'';
 }

 let sequence=0;
 function fields(targets){
  return containers().flatMap(box=>{
   const info=describe(box);
   if(!info)return [];
   box.dataset.einerField||=String(++sequence);
   const label=labelOf(box,info);
   const required=/\*\s*$/.test(label)||box.matches('[aria-required="true"]')||!!box.querySelector('[aria-required="true"],[required],abbr[title="required" i]');
   const invalid=box.matches('[aria-invalid="true"]')||!!box.querySelector('[aria-invalid="true"]')||
    !!info.control.validity&&!info.control.validity.valid&&info.type==='text'||
    shown('[data-automation-id="errorMessage"],[data-automation-id="inputAlert"]',box).length>0;
   const unavailable=info.control.matches(':disabled,[aria-disabled="true"]')||(info.type==='text'&&info.control.readOnly);
   return [{...(targets?.get?.(info.control)&&{retry:targets.get(info.control)}),invalid,unavailable,id:box.dataset.einerField,label:label.replace(/\s*\*+\s*$/,''),type:info.type,required,value:valueOf(info),
    maxLength:info.control.maxLength>0?info.control.maxLength:0,multiline:info.control.tagName==='TEXTAREA',...sectionOf(box)}];
  });
 }
 function sections(){
  const result={};
  for(const button of shown('button')){
   if(!/^add( another)?( language)?$/i.test(clean(button.innerText))&&button.dataset.automationId!=='add-button')continue;
   for(let node=button.parentElement;node&&node!==document.body;node=node.parentElement){
    const found=sectionKind(headingOf(node));
    if(!found)continue;
    if(!found.number&&!result[found.section]){
     const numbers=all('h3,h4,h5',node).map(el=>sectionKind(el.textContent)).filter(k=>k&&k.section===found.section&&k.number);
     result[found.section]={count:numbers.length,button};
    }
    if(!found.number)break;
   }
  }
  return result;
 }

 // A school-only row after a completed qualification may be an import artifact.
 // Offer the site's own Delete button only for that specific numbered group.
 function duplicateSchool(field,items){
  if(field.section!=='education'||!field.index||plain(field.label)!=='degree'||field.value||!field.required)return null;
  const rows=items.filter(f=>f.section==='education');
  const row=rows.filter(f=>f.index===field.index);
  const school=f=>/^(school|university|institution)/i.test(f.label);
  const name=row.find(school)?.value;
  if(!name||row.filter(f=>f.value).length!==1)return null;
  const normalized=value=>plain(value).replace(/^uc (berkeley|davis|san diego|irvine|los angeles)$/,'university of california $1').replace(/[, -]+/g,' ');
  const first=rows.find(f=>f.index<field.index&&school(f)&&
   (normalized(f.value)===normalized(name)||normalized(name)==='university of california'&&normalized(f.value).startsWith('university of california '))&&
   rows.some(d=>d.index===f.index&&plain(d.label)==='degree'&&d.value&&!d.invalid));
  if(!first)return null;
  const box=document.querySelector('[data-einer-field="'+CSS.escape(field.id)+'"]');
  for(let node=box?.parentElement;node&&node!==document.body;node=node.parentElement){
   const heading=sectionKind(headingOf(node));
   if(heading?.section!=='education'||heading.number!==field.index+1)continue;
   if(rows.some(f=>f.index!==field.index&&node.querySelector('[data-einer-field="'+CSS.escape(f.id)+'"]')))return null;
   const buttons=shown('button,[role="button"],a',node).filter(el=>
    !el.matches(':disabled,[aria-disabled="true"]')&&/^(delete|remove)( education( \d+)?)?$/.test(plain(el.innerText||el.getAttribute('aria-label'))));
   const button=buttons.length===1?buttons[0]:null;
   const partial=shown('textarea,input:not([type="hidden"])',node).some(el=>
    !el.matches('[type="radio"],[type="checkbox"]')&&clean(el.value)&&!el.closest('[data-einer-field="'+row.find(school).id+'"]'));
   if(partial)return null;
   return {button,info:{id:field.id,index:field.index,name,first:first.index,removable:!!button}};
  }
  return null;
 }

 function removeDuplicate(expected){
  const items=fields(),field=items.find(f=>f.id===expected.id);
  const current=field&&duplicateSchool(field,items);
  if(!current?.button||Object.keys(current.info).some(key=>current.info[key]!==expected[key]))return false;
  current.button.click();
  return true;
 }

 // Remove just the last numbered education row from this draft. Re-read
 // the snapshot immediately before clicking because Workday can rebuild it.
 async function trimEducation(keep,snapshot){
  if(!Number.isInteger(keep)||keep<1||gate()!=='application')return false;
  const rows=()=>fields().filter(f=>f.section==='education');
  const current=rows();
  if(JSON.stringify(current.map(f=>[f.id,f.index,f.label,f.value]))!==JSON.stringify(snapshot))return false;
  const indices=[...new Set(current.map(f=>f.index))];
  if(indices.length<=keep||indices.some((n,i)=>n!==i))return false;
  const last=indices.at(-1);
  const boxes=current.map(f=>document.querySelector('[data-einer-field="'+CSS.escape(f.id)+'"]'));
  for(let node=boxes.at(-1)?.parentElement;node&&node!==document.body;node=node.parentElement){
   const heading=sectionKind(headingOf(node));
   if(heading?.section!=='education'||heading.number!==last+1)continue;
   if(!boxes.every((box,i)=>node.contains(box)===(current[i].index===last)))return false;
   const buttons=shown('button,[role="button"],a',node).filter(el=>
    !el.matches(':disabled,[aria-disabled="true"]')&&[el.innerText,el.getAttribute('aria-label'),el.title]
     .some(text=>['delete','remove','delete education','remove education','delete education '+(last+1),'remove education '+(last+1)].includes(plain(text))));
   if(buttons.length!==1)return false;
   buttons[0].click();
   return !!await waitFor(()=>new Set(rows().map(f=>f.index)).size===last);
  }
  return false;
 }

 // CC-305 presents one choice, sometimes rendered as three separate checkboxes.
 function disabilityGroup(){
  const inputs=all('input[type="checkbox"],input[type="radio"]').filter(el=>visible(el)||visible(el.labels?.[0]));
  const label=el=>clean(el.labels?.[0]?.textContent||el.getAttribute('aria-label')||
   el.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent).join(' '));
  // Start with a disability option and expand only to its nearest three-choice group.
  const anchors=inputs.filter(el=>/disabilit|disabled/i.test(label(el))&&!/veteran|accommodation|military/i.test(label(el)));
  if(!anchors.length)return null;
  let box=anchors[0].parentElement;
  while(box&&inputs.filter(el=>box.contains(el)).length<3)box=box.parentElement;
  if(!box||!anchors.every(el=>box.contains(el)))return null;
  const controls=inputs.filter(el=>box.contains(el));
  const options=controls.map(label);
  if(options.length!==3||options.some(text=>!text||/veteran|accommodation|military/i.test(text)))return null;
  const question=clean(box.querySelector('legend')?.textContent||box.getAttribute('aria-label')||
   box.innerText.match(/please check one[^\n]*/i)?.[0]||'Disability status').slice(0,300);
  const selected=controls.filter(el=>el.checked);
  const field={id:'cc305',label:'Disability status',type:'disabilityChoice',question,options,
   required:question.includes('*')||controls.some(el=>el.required||el.getAttribute('aria-required')==='true')||
    !!box.closest('[aria-required="true"]')||/please check one[^\n]*\*/i.test(document.body.innerText),
   value:selected.length===1?'selected':'',invalid:selected.length>1||controls.some(el=>el.getAttribute('aria-invalid')==='true'),
   unavailable:selected.length>0||controls.some(el=>el.disabled||el.getAttribute('aria-disabled')==='true')};
  return {field,controls};
 }
 function scan(targets){
  const step=clean(shown('[data-automation-id="progressBarActiveStep"]')[0]?.innerText.replace(/(current )?step \d+ of \d+/i,''))||
   clean(shown('main h2,h2')[0]?.innerText);
  const next=shown(nextSelector)[0];
  const items=fields(targets);
  const selfIdentify=/\bself[ -]?identif(?:y|ication)\b/i.test(step)||
   shown('main h1,main h2,main h3,main [role="heading"]').some(el=>/voluntary self[ -]?identification of disability/i.test(el.innerText));
  const group=selfIdentify&&disabilityGroup();
  if(group){
   const ids=group.controls.map(el=>el.closest('[data-einer-field]')?.dataset.einerField);
   for(let i=items.length-1;i>=0;i--)if(ids.includes(items[i].id)){
    group.field.required||=items[i].required;
    items.splice(i,1);
   }
   items.push(group.field);
  }
  for(const item of items){
   if(selfIdentify)item.selfIdentify=true;
   const duplicate=duplicateSchool(item,items);
   if(duplicate)item.duplicate=duplicate.info;
  }
  const checklist=items.filter(f=>f.required&&f.label).map(f=>{
   const section={work:'Work experience',education:'Education',website:'Website',language:'Language'}[f.section];
   const label=section?section+' '+(f.index+1)+' · '+f.label:f.label;
   return {label,...(targets&&{id:f.id}),...(!selfIdentify&&!f.value&&f.retry&&{retry:f.retry}),complete:!!f.value&&!f.invalid,...(f.duplicate&&{duplicate:f.duplicate})};
  });
  const resumeId=items.some(f=>f.type==='file')?resumeTarget()?.key:null;
  const loading=(!items.length&&!/^review/i.test(step)&&!ready()&&!Object.keys(sections()).length)||!!shown('main [aria-busy="true"],[data-automation-id="loadingIndicator"],[data-automation-id="file-upload-progress"]').length;
  return {step,checklist,resumeId,loading,review:/^review\b/i.test(step)||plain(next?.innerText)==='submit',
   signature:step+'|'+items.map(f=>f.label).join('|'),fields:items,
   errors:shown('[data-automation-id="errorMessage"],[data-automation-id="inputAlert"]').map(el=>clean(el.innerText)).filter(Boolean).slice(0,6),
   sections:Object.fromEntries(Object.entries(sections()).map(([key,value])=>[key,{count:value.count}]))};
 }

 // Workday may list the same referral source under multiple internal IDs.
 // Only the source field can break an exact tie by taking the first enabled row.
 function pick(options,value,key){
  if(key==='currency'||key==='availability')
   return globalThis.einerApplicationOption(key,options,el=>el.innerText||el.textContent);
  const want=plain(value);
  const texts=options.map(el=>plain(el.innerText||el.textContent));
  const only=test=>{const found=texts.map((text,i)=>test(text)?i:-1).filter(i=>i>=0);return found.length===1?options[found[0]]:null;};
  if(key==='source')return options.find((el,i)=>texts[i]===want&&
   !el.closest('[aria-disabled="true"],:disabled,[aria-hidden="true"]')&&!el.querySelector('input:disabled'))||null;
  const exact=only(text=>text===want);
  if(exact)return exact;
  if(key==='contactMethod'){
   const labels={email:/^e-?mail(?: address)?$/,phone:/^(?:mobile )?(?:phone|telephone)(?: call)?$/,sms:/^(?:sms|text(?: message)?)(?: \(sms\))?$/};
   return only(text=>labels[want]?.test(text));
  }
  if(key==='language')return null;
  if(key==='languageLevel')return only(text=>text.replace(/^(?:level )?\d+\s*[-:.–]\s*/,'').replace(/ proficiency$/,'')===want);
  if(want==='decline')return only(text=>/(do not|don't|choose not to|prefer not|decline|not wish)/.test(text));
  if(key==='annualSalary'){
   const amount=Number(want);
   const number=part=>Number(part.replace(/k$/,''))*(part.endsWith('k')?1000:1);
   return only(text=>{
    const pay=text.replace(/usd|\$|,|\s/g,'');
    const range=pay.match(/^(\d+k?)(?:-|–|—|to)(\d+k?)$/);
    if(range)return amount>=number(range[1])&&amount<=number(range[2]);
    return /^\d+k?$/.test(pay)&&number(pay)===amount;
   });
  }
  if(key==='jobAuthorization')return only(text=>/^yes[.!]?$/.test(text));
  if(key==='gender')return only(text=>text===(want==='man'?'male':want==='woman'?'female':want));
  if(key==='veteran'&&want==='no')return only(text=>/\bnot a (protected )?veteran\b/.test(text))||only(text=>text.startsWith('no'));
  if(key==='degree'){
   const level=[/bachelor|\bb\.?sc?\b|\bbeng\b|\bba\b/,/master|\bm\.?sc?\b|\bmba\b|\bmeng\b/,/doctor|ph\.?d/,/associate/,/high school|secondary/].find(re=>re.test(want));
   return level?only(text=>level.test(text)):null;
  }
  if(want==='yes'||want==='no')return only(text=>new RegExp('^'+want+'\\b').test(text));
  if(key==='phoneCode'){const code=want.match(/\(\+\d+\)/)?.[0];return code?only(text=>text.includes(code)&&text.includes(want.split(' (')[0])):null;}
  return only(text=>text.startsWith(want+' ')||text.startsWith(want+','))||only(text=>text.startsWith(want));
 }

 const options=()=>shown('[data-automation-id="promptOption"],[role="listbox"] [role="option"]').filter((el,_,list)=>!list.some(other=>other!==el&&el.contains(other)));
 // Some source searches show radio rows instead of listbox options.
 function sourceRows(info){
  const roots=[info.multi];
  for(const attr of ['aria-controls','aria-owns']){
   for(const id of (info.control.getAttribute(attr)||'').split(/\s+/)){
    const list=document.getElementById(id);
    if(list)roots.push(list);
   }
  }
  const rows=roots.flatMap(root=>shown('[role="radio"],label:has(input[type="radio"]),input[type="radio"]',root))
   .map(el=>el.labels?.[0]||el);
  return [...new Set([...rows,...options()])];
 }
 async function waitFor(read,time=3000){
  for(const end=Date.now()+time;Date.now()<end;await wait(100)){const found=read();if(found)return found;}
  return null;
 }

 async function choose(info,value,kind,code){
  if(info.type==='radio'){
   const labels=info.radios.map(el=>el.labels?.[0]).filter(Boolean);
   const label=pick(labels,value,kind);
   if(!label)return 'unmatched';
   await click(label);await wait(100);
   return info.radios.some(el=>el.checked)?'filled':'failed';
  }
  if(info.type==='dropdown'){
   const before=clean(info.control.innerText);
   await click(info.control);
   if(!await waitFor(()=>options().length))return 'failed';
   const option=kind==='state'?options().find(el=>[plain(value),plain(code)].includes(plain(el.innerText))):pick(options(),value,kind);
   if(!option){await key(info.control,'Escape',27);return 'unmatched';}
   const chosen=clean(option.innerText);
   await click(option);
   if(kind==='source')return await waitFor(()=>plain(valueOf(info))===plain(value))?'filled':'failed';
   return await waitFor(()=>{const now=clean(info.control.innerText);return now!==before||now===chosen;})?'filled':'failed';
  }
  const query=kind==='phoneCode'?value.split(' (')[0]:value;
  await write(info.control,query);
  info.control.focus();await key(info.control,'Enter',13);
  // Some tenants commit the result on Enter, others show a search menu.
  const selected=()=>kind==='source'&&plain(valueOf(info))===plain(value);
  const option=await waitFor(()=>selected()||pick(kind==='source'?sourceRows(info):options(),value,kind),4000);
  if(selected())return 'filled';
  if(!option){setValue(info.control,'');await key(info.control,'Escape',27);return 'unmatched';}
  if(option===true)return 'failed';
  await click(option);
  return await waitFor(()=>kind==='source'?selected():valueOf(info))?'filled':'failed';
 }

 // Recheck before writing in case Workday restored an answer after the scan.
 async function fill(id,instruction,original){
  if(id==='cc305'){
   const field=scan().fields.find(f=>f.id===id);
   if(!field||field.unavailable||JSON.stringify(field.options)!==JSON.stringify(instruction.options))return 'kept';
   const target=disabilityGroup()?.controls[instruction.index];
   if(!target)return 'failed';
   await click(visible(target)?target:target.labels[0]);
   await wait(150);
   const current=disabilityGroup();
   return current?.field.value&&current.controls[instruction.index]?.checked?'filled':'failed';
  }
  // Match only an unambiguous replacement on the same information step.
  if(original){
   const current=scan();
   if(!/^my information$/i.test(current.step))return 'failed';
   const matching=current.fields.filter(f=>f.label===original.label&&f.type===original.type&&f.section===original.section&&f.index===original.index);
   if(!matching.some(f=>f.id===id)){
    if(matching.length!==1||matching[0].value||matching[0].unavailable)return 'failed';
    id=matching[0].id;
   }
  }
  const box=document.querySelector('[data-einer-field="'+CSS.escape(id)+'"]');
  const info=box&&describe(box);
  if(!info)return 'failed';
  const current=valueOf(info);
  if((current&&current!==instruction.defaultValue)||info.control.matches(':disabled,[aria-disabled="true"]')||(info.type==='text'&&info.control.readOnly))return 'kept';
  if(info.type==='text'){
   let value=String(instruction.value??'');
   if(info.control.maxLength>0&&value.length>info.control.maxLength&&instruction.key==='annualSalary')return 'unmatched';
   if(info.control.maxLength>0)value=value.slice(0,info.control.maxLength);
   if(!value)return 'unmatched';
   await write(info.control,value);await wait(50);
   return info.control.value===value?'filled':'failed';
  }
  if(info.type==='checkbox'){
   if(!instruction.check)return 'kept';
   await click(visible(info.control)?info.control:info.control.labels?.[0]||info.control);await wait(100);
   return info.control.checked?'filled':'failed';
  }
  if(info.type==='date'){
   if(info.control.type==='date'){
    if(info.control.readOnly||!instruction.day||!instruction.month||!instruction.year)return 'unmatched';
    const iso=[instruction.year,instruction.month,instruction.day].join('-');
    setValue(info.control,iso);
    await wait(100);
    return info.control.value===iso?'filled':'failed';
   }
   for(const part of info.dates){
    const name=part.dataset.automationId.match(/dateSection(Month|Day|Year)/)?.[1];
    const value=name==='Month'?instruction.month:name==='Year'?instruction.year:instruction.day;
    if(!value)return 'unmatched';
   }
   for(const part of info.dates){
    const name=part.dataset.automationId.match(/dateSection(Month|Day|Year)/)[1];
    if(part.value.trim())continue;
    await write(part,String(name==='Month'?instruction.month:name==='Year'?instruction.year:instruction.day));
   }
   await wait(100);
   return valueOf(info)?'filled':'failed';
  }
  if(info.type==='file')return 'kept';
  if(instruction.value===undefined)return 'unmatched';
  return choose(info,instruction.value,instruction.key,instruction.code);
 }

 // Only adjust whitespace in existing descriptions. Never copy profile roles
 // into Workday or infer which profile entry an imported row represents.
 function formatExperience(){
  for(const box of containers()){
   const el=box.querySelector('textarea');
   if(!el||!visible(el)||el===document.activeElement||el.readOnly||el.matches(':disabled,[aria-disabled="true"]'))continue;
   if(sectionOf(box).section!=='work'||!/^(role |job |work )?description$/.test(plain(labelOf(box,{control:el}))))continue;
   const value=el.value;
   const cleanText=value.replace(/[ \t\u00a0]+$/gm,'').replace(/([^\s])[ \t\u00a0]+([•●▪◦])(?=[ \t])/g,'$1\n$2')
    .replace(/^([•●▪◦])[ \t\u00a0]*(?=\S)/gm,'$1 ').replace(/\n{3,}/g,'\n\n').trim();
   if(!cleanText||cleanText===value||!el.isConnected||el.maxLength>=0&&cleanText.length>el.maxLength)continue;
   setValue(el,cleanText);
  }
 }

 async function add(section){
  if(section==='work')return false;
  const entry=sections()[section];
  if(!entry)return false;
  await click(entry.button);
  return !!await waitFor(()=>(sections()[section]?.count||0)>entry.count);
 }

 // The initial parser is separate from the later My Experience attachment.
 function importArea(){
  const heading=shown('h1,h2,h3,[role="heading"],[data-automation-id="progressBarActiveStep"]').find(el=>
   /^(?:current step \d+ of \d+ )?auto[ -]?fill (with|from) (my )?resume$/.test(plain(el.innerText).normalize('NFD').replace(/[\u0300-\u036f]/g,'')));
  if(heading&&!heading.closest('button,a,[role="button"]'))return heading.closest('[role="dialog"],main')||document.body;
  // The WEX upload title can be plain text rather than a semantic heading.
  if(!/\/apply\/(?:autofillWithResume|autofillFromResume|autofill)\/?$/i.test(location.pathname))return null;
  const body=plain(document.body.innerText);
  if(/uploading your resume or cv/.test(body)&&/drop file here|select file/.test(body))return document.body;
  return null;
 }
 function importNext(area){
  const selector='button,[role="button"]';
  const matches=el=>/^(continue|save and continue|next)$/.test(plain(el.innerText||el.getAttribute('aria-label')));
  const local=shown(selector,area).filter(matches);
  const choices=local.length||area.closest('[role="dialog"]')?local:shown(selector).filter(matches);
  return choices.length===1?choices[0]:null;
 }
 function importStatus(){
  if(gate()!=='import')return null;
  const area=importArea();
  if(!area)return null;
  const files=all('input[type="file"]',area);
  const input=files[0];
  const attached=savedUpload(area);
  const busy=shown('[aria-busy="true"],[data-automation-id="file-upload-progress"]',area).length>0;
  const next=importNext(area);
  const ready=files.length<=1&&attached&&!busy&&!!next&&!next.matches(':disabled,[aria-disabled="true"]');
  let key=null;
  if(!attached&&!busy&&files.length===1&&!input.files.length&&!input.matches(':disabled,[aria-disabled="true"]')&&
     !/additional|cover.?letter|portfolio|supporting/i.test([input.name,input.id,input.getAttribute('aria-label'),...[...input.labels||[]].map(el=>el.innerText)].join(' '))){
   if(!resumeKeys.has(input))resumeKeys.set(input,crypto.randomUUID());
   key=resumeKeys.get(input);
  }
  return {key,ready,attached,busy,files:files.length,selected:!!input?.files.length};
 }
 async function importResume(id,file){
  if(!id||importStatus()?.key!==id)return false;
  setFile(importArea().querySelector('input[type="file"]'),file);
  return true;
 }
 async function continueImport(){
  if(!importStatus()?.ready)return false;
  const next=importNext(importArea());
  await click(next);
  return true;
 }

 async function attach(id,file){
  // The form may have changed while the PDF was being generated.
  const target=resumeTarget();
  if(!target||target.key!==id)return false;
  const {control,box}=target;
  setFile(control,file);
  return !!await waitFor(()=>shown('[data-automation-id="file-upload-successful"],[data-automation-id="file-upload-item-name"]',box).length,30000);
 }
 function setFile(control,file){
  const bytes=Uint8Array.from(atob(file.base64),c=>c.charCodeAt(0));
  const transfer=new DataTransfer();
  transfer.items.add(new File([bytes],file.name,{type:file.mimeType}));
  control.files=transfer.files;
  control.dispatchEvent(new Event('input',{bubbles:true}));
  control.dispatchEvent(new Event('change',{bubbles:true}));
 }

 const sent=()=>/application (has been |was )?(successfully )?submitted|thank you for (applying|your application)|successfully submitted/i.test(clean(document.body?.innerText));
 function submitButton(){
  const button=shown(nextSelector)[0];
  return button&&!button.disabled&&plain(button.innerText)==='submit'&&!sent()?button:null;
 }
 const ready=()=>!!submitButton();
 // Only for the applicant's own press of Submit in Einer. One click, never repeated.
 async function submit(){
  const button=submitButton();
  if(!button)return null;
  const filter=button.parentElement?.querySelector(':scope > [data-automation-id="click_filter"]');
  await click(filter||button);
  const confirmed=!!await waitFor(sent,30000);
  return {confirmed,errors:confirmed?[]:scan().errors};
 }

 // Only ever moves to the next step.
 async function next(){
  const button=shown(nextSelector)[0]||shown('button').find(el=>/^save and continue$/i.test(clean(el.innerText)));
  if(!button||button.disabled||!/^(save and continue|next|continue)$/i.test(clean(button.innerText)))return false;
  const filter=button.parentElement?.querySelector(':scope > [data-automation-id="click_filter"]');
  await click(filter||button);return true;
 }

 globalThis.einerWorkdayForm={use,accountArea,trimEducation,removeDuplicate,gate,tap,press,signIn,register,boxes,scan,fill,formatExperience,add,attach,importStatus,importResume,continueImport,next,ready,submit};
})();
