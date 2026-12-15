// Runs in the extension's isolated world. No page messages or submissions. Resume attachment requires an explicit extension action.
(() => {
  if (globalThis.einerGreenhouse?.version === 'forms-v35') return;
  const workable=globalThis.einerWorkable;
  const groups=workable||globalThis.einerAshby;
  const zoho=globalThis.einerZoho;
  const ashby=globalThis.einerAshby;
  const jazz=location.protocol==='https:'&&window===window.top&&/^[a-z0-9-]+\.applytojob\.com$/i.test(location.host);
  const jazzFields={firstname:'firstName',lastname:'lastName',email:'email',phone:'phone',address:'addressLine',
    city:'city',state:'stateProvince',postal:'postalCode',linkedin:'linkedinUrl',website:'website'};
  const jazzKind=el=>{
    const key=el.id.match(/^resumator-([a-z]+)-value$/)?.[1];
    return Object.hasOwn(jazzFields,key)?jazzFields[key]:'';
  };
  const hosts = new Set(['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io']);
  let pageUrl = '', documentKey = '', sequence = 0, elements = new Map(), ids = new WeakMap(), filled = new WeakMap();
  let lastRun,applying=false;
  const partial=new WeakMap();
  async function checkBackground(request) {
    if(request.background&&!await chrome.runtime.sendMessage({type:'einer-check-apply',runId:request.runId}))throw Error('Application changed.');
  }
  let operation = 0, browserToken='';
  document.addEventListener('keydown',event=>{
    if(event.isTrusted&&event.key==='Escape'&&(browserToken||applying)){
      operation++;
      if(browserToken)chrome.runtime.sendMessage({type:'einer-input-stop',token:browserToken}).catch(()=>{});
      browserToken='';
    }
  },true);
  globalThis.chrome?.runtime?.onMessage.addListener(message=>{if(message?.type==='einer-history-reset')operation++;});
  function reset() {
    if (pageUrl === location.href) return;
    operation++; pageUrl = location.href; documentKey = crypto.randomUUID(); sequence = 0;
    elements = new Map(); ids = new WeakMap(); filled = new WeakMap();
  }
  function visible(el) {
    const css = getComputedStyle(el);
    return el.isConnected && (!el.checkVisibility || el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) && el.getClientRects().length > 0 && css.visibility !== 'hidden' && css.display !== 'none' && css.opacity !== '0' && !el.closest('[hidden],[aria-hidden="true"],[inert]');
  }
  const clean = s => (s || '').replace(/\s+/g,' ').trim();
  function label(el) {
    if(workable)return clean(workable.label(el)).slice(0,2000);
    if(zoho)return zoho.label(el);
    if(jazz&&el.id==='resumator-postal-value'&&!el.labels?.length)return 'Postal / ZIP code';
    if(ashby)return clean(ashby.title(el)).slice(0,2000);
    const refs = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ');
    const wrapper=el.closest('.select,.select__container,.input-wrapper,.text-input-wrapper,.textarea-wrapper,.question,.field');
    const labels=wrapper?.querySelectorAll('label,.select__label,.input-label')||[];
    const nearby=labels.length===1?labels[0].textContent:'';
    const linked=clean([...el.labels||[]].map(l=>l.textContent).join(' ')||refs);
    const aria=clean(el.getAttribute('aria-label'));
    const informative=text=>text&&!/^(?:select|search|choose|select an option)[. …]*$/i.test(text);
    const own=clean([linked,nearby,aria,el.getAttribute('placeholder')].find(informative)||linked||aria);
    const group=el.closest('fieldset,[role="radiogroup"],[role="group"]');
    const legend=clean(group?.querySelector('legend')?.textContent||document.getElementById(group?.getAttribute('aria-labelledby'))?.textContent||group?.getAttribute('aria-label'));
    return clean((['radio','checkbox'].includes(el.type) && legend ? legend + ' — ' : '') + (own || el.name || el.id || 'Unlabelled field')).slice(0,2000);
  }
  function kind(el, title) {
    if(workable)return workable.kind(el);
    if(zoho)return zoho.kind(el);
    if(jazz&&jazzKind(el))return jazzKind(el);
    const normalized = title.toLowerCase().replace(/\*/g,'').replace(/\s*\((?:required|optional)\)\s*/g,'').replace(/[:\s]+$/g,'').trim();
    const names = {
      'first name':'firstName','given name':'firstName','last name':'lastName','family name':'lastName','surname':'lastName',
      'full name':'fullName','name':'fullName','email':'email','email address':'email','phone':'phone','phone number':'phone','mobile phone':'phone',
      'linkedin':'linkedinUrl','linkedin profile':'linkedinUrl','linkedin url':'linkedinUrl','linkedin profile url':'linkedinUrl',
      'website':'website','portfolio':'website','website or portfolio link':'website','website url':'website','github':'github','github url':'github',
      'location':'location','current location':'location',
    };
    if (/^(?:country|country code|phone country code|dial code)$/.test(normalized) &&
        (el.id === 'country' || /phone|dial|country_code/.test(el.id+' '+el.name) || el.closest('.phone-input,.phone-field'))) return 'phoneCountry';
    const education = {'school':'institution','university':'institution','school / university':'institution','institution':'institution',
      'degree':'degree','discipline':'discipline','field of study':'discipline','major':'discipline','gpa':'gpa'};
    if (education[normalized]) return education[normalized];
    if (names[normalized]==='location' && isCombo(el)) return '';
    if (names[normalized]) return names[normalized];
    // Legacy Greenhouse controls sometimes omit labels but retain standard identifiers.
    if (!el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) {
      const key = (el.name || el.id).replace(/^job_application\[|\]$/g,'');
      return {first_name:'firstName',last_name:'lastName',email:'email',phone:'phone'}[key] || '';
    }
    return '';
  }
  function roots() {
    if(workable)return workable.roots();
    if(zoho)return zoho.roots();
    if(jazz){
      if(!/^\/apply\/[a-z0-9_-]+(?:\/[^/]+)?\/?$/i.test(location.pathname))return [];
      return [...document.querySelectorAll('form#form_submit_new_resume')].filter(form=>
        new URL(form.action,location.href).origin===location.origin&&form.querySelector('#resumator-email-value'));
    }
    if(ashby)return ashby.roots();
    if (!hosts.has(location.hostname)) return [];
    return [...document.querySelectorAll('form')].filter(form =>
      form.id === 'application-form' || form.id === 'application_form' || form.id === 'job_application' ||
      (form.querySelector('#first_name,[name="job_application[first_name]"]') && form.querySelector('#email,[name="job_application[email]"]')));
  }
  function controls() {
    if(workable)return workable.controls().filter(el=>visible(workable.isGroup(el)?el.closest('fieldset'):el));
    if(zoho)return zoho.controls().filter(el=>visible(el));
    if(ashby)return ashby.controls().filter(el=>visible(ashby.isGroup(el)?el.closest("fieldset"):el));
    return [...new Set(roots().flatMap(form => [...form.querySelectorAll('input,textarea,select,[role="combobox"]')]))].filter(el =>
      (!jazz||jazzKind(el)||el.id.startsWith('resumator-questionnaire-'))&&
      !['hidden','file','password','submit','reset','button','image'].includes(el.type) && (el.getAttribute('role')==='combobox' ? visible(shell(el)) : visible(el)) &&
      // React-select uses an unlabelled proxy input to implement native required validation.
      !(el.tagName==='INPUT' && !el.id && !el.name && !el.labels?.length && el.closest('[class*="select-shell"]') && el.getAttribute('role') !== 'combobox') &&
      !(el.getAttribute('role') === 'combobox' && el.querySelector('input[role="combobox"]')));
  }
  const educationKinds = new Set(['institution','degree','discipline','gpa']);
  const comboKinds = new Set(['phoneCountry','institution','degree','discipline']);
  const normalize = value => clean(value).normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  function indexOfEducation(el,key) {
    const explicit=(el.id+' '+el.name).match(/--(\d+)|educations?\]\[(\d+)\]|educations?_(\d+)_/);
    return explicit ? Number(explicit[1]||explicit[2]||explicit[3]||0) : Math.max(0,controls().filter(e=>kind(e,label(e))===key).indexOf(el));
  }
  const shell = el => el.closest('.select-shell') || el.closest('.select__container') || el.parentElement;
  const isCombo = el => el.getAttribute('role') === 'combobox';
  function selected(el) {
    const choice=groups?.selected(el);if(choice)return choice;
    if(el.tagName==='SELECT')return el.value ? {text:clean(el.selectedOptions[0]?.textContent),token:el.value} : {text:'',token:''};
    if(isCombo(el)) {
      const option=shell(el)?.querySelector('.select__single-value,[class*="-singleValue"]');
      const flag=[...option?.querySelector('.iti__flag')?.classList||[]].find(c=>/^iti__[a-z]{2}$/.test(c));
      const country=flag?.slice(5)||'';
      const text=clean(option?.textContent||shell(el)?.querySelector('[class*="multiValue"],.select__multi-value')?.textContent);
      return {text,token:(country?country+':':'')+text,country};
    }
    if(['checkbox','radio'].includes(el.type))return {text:'',token:el.checked?'checked':''};
    return {text:el.value||'',token:el.type==='tel'?(/^[+0-9\s().-]+$/.test(el.value||'')?(el.value||'').replace(/[^0-9+]/g,''):(el.value||'')):el.value||''};
  }
  function describe(el) {
    let id = ids.get(el); if (!id) { id = String(++sequence); ids.set(el,id); elements.set(id,el); }
    const title=label(el), key=kind(el,title), choice=isCombo(el)||el.tagName==='SELECT';
    const automatic=Boolean(key && (choice ? comboKinds.has(key) : el.tagName==='INPUT' && ['text','email','tel','url','number'].includes(el.type) && !el.getAttribute('aria-autocomplete')));
    const unavailable=el.disabled||el.getAttribute('aria-disabled')==='true'||(el.readOnly&&!isCombo(el)), own=filled.get(el), current=selected(el);
    const valid=(!el.validity||el.validity.valid) && el.getAttribute('aria-invalid')!=='true';
    const success=Boolean(own?.token && current.token===own.token && valid);
    const occupied=groups?.isGroup(el)?!!current.token:el.type==='checkbox'||el.type==='radio'?el.checked:Boolean(current.token || (choice && el.value && !own));
    const freeText=el.tagName==='TEXTAREA'||(el.type==='text'&&!choice&&!el.hasAttribute('aria-autocomplete'));
    const required=el.required||!!ashby?.required(el)||el.getAttribute('aria-required')==='true'||/\*|\(required\)/i.test(title)||!!el.closest('.required,[aria-required="true"]');
    const answered=groups?.isGroup(el)?!!current.token:el.type==='radio'&&el.name?[...el.form.elements].some(other=>other.type==='radio'&&other.name===el.name&&other.checked):
      el.type==='checkbox'&&el.closest('fieldset[aria-required=true],[role=group][aria-required=true]')&&!el.required?
        !!el.closest('fieldset[aria-required=true],[role=group][aria-required=true]').querySelector('input[type=checkbox]:checked'):!!current.token.trim();
    const missing=required&&!el.disabled&&(!answered||!valid);
    const draftOptional=jazz&&el.tagName==='TEXTAREA'&&el.id.startsWith('resumator-questionnaire-');
    return {placeholder:freeText?clean(el.placeholder).slice(0,180):"",required,missing,occupied,freeText,draftOptional,combobox:isCombo(el),choiceControl:choice||['radio','checkbox'].includes(el.type),maxLength:el.maxLength,question:!!own?.question,id,label:title.replace(/\*+\s*$/,''),kind:key,educationIndex:educationKinds.has(key)?indexOfEducation(el,key):0,
      automatic:automatic&&!unavailable,
      status:success?'filled':unavailable?'unavailable':!automatic&&occupied?'existing':!automatic?'manual':own?.error||(own?.token===current.token&&!valid)?'failed':occupied?'existing':'empty',
      owner:success?own.owner:'',filledValue:success?own.value:'',
      message:own?.error || (own?.token===current.token&&!valid?'The page reports a validation error. Update Profile.':'') || (success?'':unavailable?'Unavailable on this page':!automatic?'':occupied&&!success?'Existing value preserved':'')};
  }
  function scan() {
    reset();
    const fields = controls().map(describe);
    const splitPhone=fields.some(field=>field.kind==='phoneCountry');
    fields.forEach(field=>{field.splitPhone=(workable||zoho)?!!(workable||zoho).prefix(elements.get(field.id)):splitPhone;});
    const children = [...document.querySelectorAll('iframe[src]')].filter(visible).flatMap(frame => {
      try { const url = new URL(frame.src); return ['http:','https:'].includes(url.protocol) ? [url.href] : []; } catch {return [];}
    });
    const frames = children.filter(url => { const parsed = new URL(url); return parsed.protocol === 'https:' && hosts.has(parsed.hostname); });
    const applicationUrl=workable?.applicationUrl()||zoho?.applicationUrl()||ashby?.applicationUrl()||'';
    return {documentKey,url:pageUrl,applicationUrl,workable:!!workable,zoho:!!zoho,jazz,ashby:!!ashby,supported:workable||zoho?!!applicationUrl||roots().length===1:jazz?roots().length===1:ashby?!!applicationUrl||!!roots().length:hosts.has(location.hostname),fields,frames,children};
  }
  const pause = ms => new Promise(resolve=>setTimeout(resolve,ms));
  function validRequest(request,version) {return location.href===request.url && documentKey===request.documentKey && operation===version;}
  function setText(el,value,blur=true) {
    const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
    if(blur){el.dispatchEvent(new FocusEvent('blur',{bubbles:false}));el.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));}
  }
  function degreeNames(value) {
    const key=normalize(value), names=[value];
    if (/^(bsc|bs|ba|beng|be|btech|bba)$/.test(key)||key.startsWith('bachelor'))names.push("Bachelor's Degree");
    if (/^(msc|ms|ma|meng|mtech)$/.test(key)||/^masterof(?:science|arts|engineering)/.test(key))names.push("Master's Degree");
    if(key==='mba'||key.startsWith('masterofbusinessadministration'))names.push('Master of Business Administration (M.B.A.)');
    if(key==='phd'||key==='doctorofphilosophy'||key==='dphil')names.push('Doctor of Philosophy (Ph.D.)');
    if(/^(aa|as|aas)$/.test(key)||key.startsWith('associate'))names.push("Associate's Degree");
    if(key==='md'||key==='doctorofmedicine')names.push('Doctor of Medicine (M.D.)');
    if(key==='jd'||key==='jurisdoctor')names.push('Juris Doctor (J.D.)');
    if(key==='engineersdegree')names.push("Engineer's Degree");
    if(key==='highschool'||key==='highschooldiploma')names.push('High School');
    return names;
  }
  const berkeleyNames=['UC Berkeley','University of California - Berkeley','University of California, Berkeley','University of California at Berkeley'];
  function institutionNames(value) {
    return berkeleyNames.some(name=>normalize(name)===normalize(value))?berkeleyNames:[value];
  }
  function candidatesFor(value,key) {
    return key==='degree'?degreeNames(value):key==='institution'?institutionNames(value):[value];
  }
  function matching(options,item,key) {
    if(key==='phoneCountry') {
      if(!item.country)return [];
      const iso=item.country.toLowerCase();
      return options.filter(option=>option.value?.toLowerCase()===iso || option.dataset.countryCode===iso || option.querySelector('.iti__'+iso) ||
        normalize(option.textContent)===normalize(new Intl.DisplayNames(['en'],{type:'region'}).of(item.country)+item.code));
    }
    const names=new Set(candidatesFor(item.value,key).map(normalize));
    const first=options.find(option=>names.has(normalize(option.textContent)));
    return first?[first]:[];
  }
  function enabledOptions(el){
    return [...el.options].filter(option=>!option.matches(':disabled, [hidden], optgroup[hidden] option'));
  }
  function optionsFor(el) {
    const control=el.getAttribute('aria-controls')||el.getAttribute('aria-owns');
    const list=control?.split(/\s+/).map(id=>document.getElementById(id)).find(Boolean) || document.getElementById('react-select-'+el.id+'-listbox') || shell(el);
    return [...list?.querySelectorAll('[role="option"]')||[]].filter(option=>visible(option)&&option.getAttribute('aria-disabled')!=='true');
  }
  async function browserInput(request,version,action,details={}) {
    if(!validRequest(request,version))throw Error('Filling cancelled.');
    browserToken=request.inputToken;
    const response=await chrome.runtime.sendMessage({type:'einer-input',token:request.inputToken,action,...details});
    if(!response?.ok)throw Error(response?.error||'Browser input stopped.');
    if(!validRequest(request,version))throw Error('Filling cancelled.');
    return response;
  }
  function targetPoint(el) {
    const r=el.getBoundingClientRect();
    let left=Math.max(0,r.left),top=Math.max(0,r.top),right=Math.min(innerWidth,r.right),bottom=Math.min(innerHeight,r.bottom);
    for(let parent=el.parentElement;parent;parent=parent.parentElement) {
      const css=getComputedStyle(parent),rect=parent.getBoundingClientRect();
      if(/auto|scroll|hidden|clip/.test(css.overflowY)){top=Math.max(top,rect.top);bottom=Math.min(bottom,rect.bottom);}
      if(/auto|scroll|hidden|clip/.test(css.overflowX)){left=Math.max(left,rect.left);right=Math.min(right,rect.right);}
    }
    if(right-left<2||bottom-top<2)return null;
    const x=(left+right)/2,y=(top+bottom)/2,hit=document.elementFromPoint(x,y);
    return hit&&(el===hit||el.contains(hit))?{x,y,width:right-left,height:bottom-top}:null;
  }
  async function reveal(el,request,version) {
    // Wheel steps, not scrollIntoView: let the browser choose the scroll owner.
    let stalled=0,previous='';
    for(let i=0;i<70;i++) {
      if(!el.isConnected)return false;
      const point=targetPoint(el);if(point)return true;
      const r=el.getBoundingClientRect();let area={left:0,top:0,right:innerWidth,bottom:innerHeight};
      for(let parent=el.parentElement;parent;parent=parent.parentElement) {
        if(/auto|scroll/.test(getComputedStyle(parent).overflowY)&&parent.scrollHeight>parent.clientHeight+2) {
          const box=parent.getBoundingClientRect();
          if(box.bottom>20&&box.top<innerHeight-20){area={left:Math.max(0,box.left),right:Math.min(innerWidth,box.right),top:Math.max(0,box.top),bottom:Math.min(innerHeight,box.bottom)};break;}
        }
      }
      const position=[r.top,r.bottom,area.top,area.bottom].join(':');stalled=position===previous?stalled+1:0;previous=position;
      if(stalled>3||area.bottom-area.top<2)return false;
      const delta=r.top<area.top?Math.max(-360,r.top-area.top-40):Math.min(360,r.bottom-area.bottom+40);
      if(Math.abs(delta)<1)return false;
      await browserInput(request,version,'wheel',{x:(area.left+area.right)/2,y:(area.top+area.bottom)/2,deltaY:delta,viewport:{width:innerWidth,height:innerHeight}});
      await pause(80);
    }
    return false;
  }
  async function clickControl(el,request,version) {
    for(let attempt=0;attempt<3;attempt++) {
      if(!await reveal(el,request,version))return false;
      const point=targetPoint(el);if(!point)return false;
      const aim=await browserInput(request,version,'aim',point);
      const hit=document.elementFromPoint(aim.x,aim.y);
      if(!hit||!(hit===el||el.contains(hit)))continue;
      const obstacles=[...document.querySelectorAll('button,a[href],[role="button"]')].filter(node=>node!==el&&!node.contains(el)&&!el.contains(node)&&visible(node)).slice(0,40).map(node=>{
        const rect=node.getBoundingClientRect();return {left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom};
      });
      const target={x:aim.x,y:aim.y,width:Math.min(point.width,point.height),viewport:{width:innerWidth,height:innerHeight},obstacles};
      await browserInput(request,version,'move',target);
      // Recheck the actual landing point after movement and the hover pause.
      const current=targetPoint(el),landed=document.elementFromPoint(aim.x,aim.y);
      if(!current||Math.abs(current.x-point.x)>2||Math.abs(current.y-point.y)>2||!landed||!(landed===el||el.contains(landed)))continue;
      await browserInput(request,version,'click',target);return true;
    }
    return false;
  }
  // Slips are only made in plain text boxes, never in masked or searching ones.
  const canSlip=el=>(el.tagName==='TEXTAREA'||el.matches('input:not([type]),input[type="text"],input[type="email"],input[type="url"],input[type="search"],input[type="password"]'))&&!el.getAttribute('aria-autocomplete')&&el.getAttribute('role')!=='combobox'&&!/^(numeric|tel|decimal)$/.test(el.inputMode);
  // Typing goes in short stretches, so focus and the retained value are checked between them.
  function typingChunks(value) {
   const rest=[...value],chunks=[];
   while(rest.length){let size=Math.min(rest.length,12);const space=rest.slice(0,size).lastIndexOf(' ');if(rest.length>size&&space>4)size=space+1;chunks.push(rest.splice(0,size).join(''));}
   return chunks;
  }
  async function typeBrowser(el,value,request,version,paste=false,slips=false) {
    const comparable=text=>el.type==='tel'?(/^[+0-9\s().-]*$/.test(text)?text.replace(/[^0-9+]/g,''):text):el.type==='number'?text.replace(/\.$/,''):text;
    const retained=expected=>comparable(el.value)===comparable(expected);
    if(document.activeElement!==el)return false;
    await browserInput(request,version,'key',{key:'SelectAll'});
    await browserInput(request,version,'key',{key:'Backspace'});
    if(el.value!=='')return false;
    if(paste){await browserInput(request,version,'pasteLinkedIn',{text:value});await pause(100);return document.activeElement===el&&el.value===value;}
    let expected='';
    for(const text of typingChunks(value)) {
      if(document.activeElement!==el||!retained(expected)){operation++;return false;}
      await browserInput(request,version,'type',{text,slips:slips&&canSlip(el)});expected+=text;
      if(!retained(expected))return false;
    }
    return document.activeElement===el&&retained(value);
  }
  // Follow the normal editable-combobox sequence; desktop XTest input is not
  // available to an extension. These events remain ordinary synthetic events.
  async function typeQuery(el,query,request,version) {
    let interrupted=false;
    const stop=event=>{if(event.isTrusted){interrupted=true;operation++;}};
    const events=['keydown','pointerdown','input'];
    for(const event of events)document.addEventListener(event,stop,true);
    const active=()=>{
      if(document.activeElement!==el&&validRequest(request,version))operation++;
      return !interrupted&&el.isConnected&&document.activeElement===el&&validRequest(request,version);
    };
    const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
    function edit(value,data,inputType) {
      if(!el.dispatchEvent(new InputEvent('beforeinput',{bubbles:true,cancelable:true,data,inputType})))return false;
      if(!active())return false;
      setter.call(el,value);
      el.dispatchEvent(new InputEvent('input',{bubbles:true,data,inputType}));
      return el.value===value;
    }
    try {
      if(!active())return false;
      if(document.hidden)return edit(query,query,'insertText');
      el.select();
      if(!edit('',null,'deleteContentBackward'))return false;
      let value='';
      for(const character of query) {
        if(!active()||el.value!==value)return false;
        // Incremental input lets debounced search widgets receive each update.
        const keyAccepted=el.dispatchEvent(new KeyboardEvent('keydown',{key:character,bubbles:true,cancelable:true}));
        if(!keyAccepted){el.dispatchEvent(new KeyboardEvent('keyup',{key:character,bubbles:true}));return false;}
        value+=character;
        const accepted=edit(value,character,'insertText');
        el.dispatchEvent(new KeyboardEvent('keyup',{key:character,bubbles:true}));
        if(!accepted)return false;
        await pause(45);
      }
      if(!active()||el.value!==query)return false;
      el.dispatchEvent(new Event('change',{bubbles:true}));
      return true;
    } finally {
      for(const event of events)document.removeEventListener(event,stop,true);
    }
  }
  async function choose(el,item,key,request,version) {
    if(key==='phoneCountry'&&!item.country)return 'Choose the phone country in Profile.';
    if(el.tagName==='SELECT') {
      const hits=matching(enabledOptions(el).filter(o=>o.value),item,key);
      if(hits.length!==1)return 'No matching option selected. Update Profile or choose on the page.';
      if(request.inputToken) {
        if(!await clickControl(el,request,version))return 'The dropdown is not reachable.';
        await browserInput(request,version,'key',{key:'Home'});
        const enabled=enabledOptions(el);
        const index=enabled.indexOf(hits[0]);
        if(index<0||index>200)return 'Choose this option on the page.';
        for(let i=0;i<index;i++)await browserInput(request,version,'key',{key:'ArrowDown'});
        await browserInput(request,version,'key',{key:'Tab'});
      } else setText(el,hits[0].value);
      return '';
    }
    const oldQuery=el.value, candidates=candidatesFor(item.value,key);
    const query=key==='phoneCountry'?new Intl.DisplayNames(['en'],{type:'region'}).of(item.country):key==='institution'&&candidates.length>1?'Berkeley':candidates.at(-1);
    if(request.inputToken) {
      // Selected controls may hide the search input; click its visible shell first.
      const focusTarget=getComputedStyle(el).opacity==='0'?shell(el):el;
      if(!await clickControl(focusTarget,request,version))return 'The field is covered or cannot be reached.';
      if(document.activeElement!==el)return 'The field did not receive keyboard focus.';
      if(!await typeBrowser(el,query,request,version))return 'The page did not retain the search query.';
      await browserInput(request,version,'key',{key:'ArrowDown'});
    } else {
      el.scrollIntoView({block:'center',behavior:'instant'});
      await pause(200);
      if(!validRequest(request,version))return 'Filling cancelled.';
      el.focus({preventScroll:true});
      const toggle=shell(el)?.querySelector('button[aria-label="Toggle flyout"]');
      if(el.getAttribute('aria-expanded')!=='true') {
        if(toggle)toggle.click();
        else el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',keyCode:40,which:40,bubbles:true}));
      }
      await pause(100);
      if(!validRequest(request,version))return 'Filling cancelled.';
      if(!await typeQuery(el,query,request,version))return 'Search interrupted. Review the field and try again.';
      el.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',code:'ArrowDown',keyCode:40,which:40,bubbles:true}));
      el.dispatchEvent(new KeyboardEvent('keyup',{key:'ArrowDown',code:'ArrowDown',keyCode:40,which:40,bubbles:true}));
    }
    await pause(300);
    const deadline=Date.now()+6500;
    while(Date.now()<deadline && validRequest(request,version) && el.isConnected) {
      if(document.activeElement!==el||el.value!==query){operation++;return 'Search interrupted. Review the field and try again.';}
      const hits=matching(optionsFor(el),item,key);
      if(hits.length===1&&request.inputToken) {
        if(!await clickControl(hits[0],request,version))return 'The matching option could not be reached.';
        await pause(250);return '';
      }
      if(hits.length===1) {hits[0].dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));hits[0].click();el.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape',bubbles:true}));await pause(250);return '';}
      if(hits.length>1)break;
      await pause(150);
    }
    if(request.inputToken)return 'No matching option selected. Review the field.';
    if(el.isConnected && validRequest(request,version)) {
      setText(el,oldQuery,false);el.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',code:'Escape',bubbles:true}));el.dispatchEvent(new KeyboardEvent('keyup',{key:'Escape',code:'Escape',bubbles:true}));el.blur();
    }
    return 'No matching option selected. Update Profile or choose on the page.';
  }
  async function prepareEducation(request) {
    reset();const version=operation;
    if(!validRequest(request,version))throw new Error('The application changed. Scan again.');
    const count=Math.min(Math.max(0,request.count||0),20);
    for(let i=0;i<count;i++) {
      if(!validRequest(request,version))break;
      await checkBackground(request);
      if(!validRequest(request,version))break;
      const schools=controls().filter(el=>kind(el,label(el))==='institution');
      if(schools.length>=count)break;
      const container=schools[0]?.closest('.education--container');
      const button=container?.querySelector('button.add-another-button');
      if(!button||button.type!=='button'||!visible(button)||button.disabled)break;
      const before=schools.length;
      if(request.inputToken){if(!await clickControl(button,request,version))break;}else button.click();
      await pause(250);
      if(controls().filter(el=>kind(el,label(el))==='institution').length<=before)break;
    }
    return scan();
  }
  async function fill(request) {
    reset();const version=operation;
    if(!validRequest(request,version))throw new Error('The application changed. Scan its fields again.');
    const items=[...request.fields||[]];
    // Country is filled before the separate phone input, regardless of DOM order.
    items.sort((a,b)=>(elements.get(a.id)&&kind(elements.get(a.id),label(elements.get(a.id)))==='phoneCountry'?0:1)-(elements.get(b.id)&&kind(elements.get(b.id),label(elements.get(b.id)))==='phoneCountry'?0:1));
    for(const item of items) {
      await checkBackground(request);
      if(!validRequest(request,version))break;
      const el=elements.get(item.id);
      if(!el||!controls().includes(el)||!describe(el).automatic||typeof item.value!=='string'||!item.value.trim()||item.value.length>2048)continue;
      const current=selected(el), description=describe(el), key=description.kind;
      const previous=partial.get(el);
      const resume=request.background&&previous?.runId===request.runId&&previous?.token===current.token&&previous?.value===item.value;
      if(!resume&&description.occupied){
        if(workable&&el.validity.valid&&el.getAttribute('aria-invalid')!=='true'){
          const expected=el.type==='tel'?item.value.replace(/[^0-9+]/g,''):item.value.trim();
          const matches=current.token.trim()===expected&&(!workable.prefix(el)||workable.prefix(el)===item.code);
          if(matches)filled.set(el,{value:item.value,token:current.token,owner:request.owner});
          else filled.set(el,{error:'The current value differs from the profile. Review it on Workable.'});
        }
        continue;
      }
      // Validate before writing so a rejected email cannot block a later retry.
      if(key==='email'&&el.type==='email'){
        const probe=el.cloneNode(false);
        probe.value=item.value;
        if(!probe.validity.valid){
          filled.set(el,{error:'Check the email address in Profile.'});
          continue;
        }
      }
      if(educationKinds.has(key)&&key!=='institution') {
        const school=controls().find(e=>kind(e,label(e))==='institution'&&indexOfEducation(e,'institution')===description.educationIndex);
        if(school&&selected(school).text&&!institutionNames(item.institution||'').some(name=>normalize(name)===normalize(selected(school).text))) {
          filled.set(el,{error:'The selected school differs from Profile. Review this education entry.'});continue;
        }
      }
      if(key==='phone') {
        const prefix=(workable||zoho)?.prefix(el);
        if(prefix&&prefix!==item.code){filled.set(el,{error:'Select the matching country code on the form.'});continue;}
        const country=controls().find(e=>kind(e,label(e))==='phoneCountry');
        if(country) {
          const entry=items.find(x=>elements.get(x.id)===country), actual=selected(country);
          const countryOK=entry && actual.token && matching([{textContent:actual.text,value:country.tagName==='SELECT'?country.value:'',dataset:{countryCode:actual.country},querySelector:()=>null}],entry,'phoneCountry').length===1;
          if(!countryOK){filled.set(el,{error:'Select the matching phone country before filling the number.'});continue;}
        }
      }
      let error='';
      if(isCombo(el)||el.tagName==='SELECT')error=await choose(el,item,key,request,version);
      else {
        if(el.maxLength>=0&&item.value.length>el.maxLength)continue;
        if(request.inputToken) {
          try {
            if(!await clickControl(el,request,version)||!await typeBrowser(el,item.value,request,version,key==='linkedinUrl',true))error='The page did not retain the typed value.';
            else await browserInput(request,version,'key',{key:'Tab'});
          } catch(error) {
            // Only complete a prefix left by this exact attempt in an initially empty input.
            const token=selected(el).token;
            if(request.runId&&!current.token&&token&&item.value.startsWith(token))partial.set(el,{runId:request.runId,token,value:item.value});
            throw error;
          }
        } else setText(el,item.value);
      }
      if(!validRequest(request,version))break;
      await pause(250);
      const actual=selected(el);
      const retained=isCombo(el)||el.tagName==='SELECT'?Boolean(actual.token)&&matching([{textContent:actual.text,value:el.tagName==='SELECT'?el.value:'',dataset:{countryCode:actual.country},querySelector:()=>null}],item,key).length===1:
        (el.type==='tel'?actual.token===item.value.replace(/[^0-9+]/g,''):actual.token===item.value);
      if(!retained&&!error)error='The page did not retain this value. Review the field.';
      filled.set(el,{value:item.value,token:retained&&!error?actual.token:'',owner:request.owner,error});
    }
    await pause(300);return scan();
  }
  async function run(request) {
    const version=operation;
    if(request.runId){
      if(lastRun?.id===request.runId&&lastRun.version!==operation)throw Error('Filling cancelled.');
      lastRun={id:request.runId,version:operation};
    }
    applying=true;
    try{
      // Open custom menus while the original tab still owns keyboard focus.
      if(request.menuAnswers?.length){
        await answerQuestions({...request,background:true,answers:request.menuAnswers});
        if(lastRun.version!==operation)throw Error('Filling cancelled.');
      }
      const reviewHistory=workable&&request.history?await workable.fillHistory(request.history,{
        setText,pause,valid:()=>validRequest(request,version),
        check:()=>checkBackground(request)
      }):[];
      const result=await runFields(request);
      if(workable)result.reviewHistory=reviewHistory;
      if(request.runId&&lastRun.version!==operation)throw Error('Filling cancelled.');
      return result;
    }finally{applying=false;browserToken='';}
  }
  async function runFields(request) {
    const prepared=await prepareEducation(request);
    const fields=prepared.fields.filter(field=>field.automatic).flatMap(field=>{
      const value=request.values?.[field.kind+':'+field.educationIndex];
      return value?[{id:field.id,...value}]:[];
    });
    return fill({...request,fields});
  }

  function questionMatch(key,value,options,regions=[]){
    const norm=text=>clean(text).toLowerCase().replace(/[’']/g,'').replace(/[^a-z0-9]+/g,' ').trim();
    if(key==='currency'||key==='availability')return globalThis.einerApplicationOption(key,options,o=>o.text);
    if(key==='workArrangement'){
      const labels={Remote:['remote','fully remote','100 remote','remote only'],Hybrid:['hybrid'], 'On-site':['on site','onsite','in office']};
      const matches=options.filter(o=>labels[value]?.includes(norm(o.text)));
      return matches.length===1?matches[0]:null;
    }
    if(key==='residencyState'){
      const name=norm(value),code=norm(regions[0]);
      const names=code?[name,code,name+' '+code,code+' '+name]:[name];
      return options.find(option=>names.includes(norm(option.text)))||null;
    }
    if(key==='city'){
      const cities=options.filter(({text})=>norm(text)===norm(value)||norm(text.split(',')[0])===norm(value));
      const local=cities.find(({text})=>regions.some(region=>norm(text.split(',')[1])===norm(region)));
      if(local)return local;
      // A known US state has both its full name and postal code. Never select another state.
      if(regions.length===2)return cities.find(({text})=>norm(text)===norm(value))||null;
      return cities[0]||null;
    }
    if(key==='compensation'){
      const amount=Number(value);
      const hits=options.filter(({text})=>{
        const label=clean(text).replace(/USD|[$,]/gi,'').trim();
        const range=label.match(/^(\d+)(k)?(?:\s*(?:[-–—]|to)\s*(\d+)(k)?)?$/i);
        if(!range)return false;
        const low=Number(range[1])*(range[2]||range[4]&&Number(range[1])<1000?1000:1);
        const high=range[3]?Number(range[3])*(range[4]?1000:1):low;
        return low<=amount&&amount<=high;
      });
      return hits.length===1?hits[0]:null;
    }
    const exact=options.filter(o=>norm(o.text)===norm(value));
    if(exact.length)return exact.length===1?exact[0]:null;
    const matches=options.filter(({text})=>{
      const option=norm(text);
      if(value==='Decline')return option==='prefer not to answer'||option==='i prefer not to respond'||option==='prefer not to disclose'||option==='i do not wish to provide this information'|| /^(?:i )?(?:prefer (?:not to|to not)|do not wish to|dont wish to|decline to|choose not to) (?:say|answer|respond|disclose|identify|self identify|specify|share)(?: .*)?$/.test(option)||option==='decline to state';
      if(key==='workAuthorization'&&/^(yes i am|no i am not)( (legally |lawfully )?authorized to work( in (the )?(us|usa|united states))?)?$/.test(option))return option.startsWith(value.toLowerCase()+' ');
      if(key==='usPerson'&&/^(yes i am|no i am not)( a (us|united states) person)?$/.test(option))return option.startsWith(value.toLowerCase()+' ');
      if(key==='citizenship'&&/^(yes i am|no i am not) a (us|united states) citizen$/.test(option))return option.startsWith(value.toLowerCase()+' ');
      if(key==='hispanic'&&value==='No')return /^(?:no )?(?:i am |im )?not hispanic (?:or )?latino$/.test(option);
      if(key==='hispanic'&&value==='Yes')return /^(?:yes )?(?:i am |im )?hispanic (?:or )?latino$/.test(option);
      if(key==='referral'&&value==='N/A')return /^(?:none|not applicable|no referral)$/.test(option);
      if(key==='gender'&&value==='Woman')return /^(female|woman female|female woman|woman she her)$/.test(option);
      if(key==='gender'&&value==='Man')return /^(male|man male|male man|man he him|man he him his)$/.test(option);
      if(key==='race'&&value==='East Asian')return /^(asian|asian east asian|east asian(?: e g | including | chinese | japanese ).+)$/.test(option);
      if(key==='veteran'&&value==='No')return option==='no i am not a veteran or active member'||/^(?:i am |im )?(?:not a (?:protected )?veteran|no i am not a (?:protected )?veteran|i do not identify as a protected veteran)$/.test(option);
      if(key==='disability'){
        // Match only direct equivalents. A non-disclosure answer is never a negative answer.
        if(value==='No')return /^(?:no )?i (?:do not|dont) (?:have (?:a |any )?|identify as (?:a person|an individual) with (?:a )?)(?:disability|disabilities|chronic condition)(?: or (?:a )?chronic condition)?$/.test(option)
          || /^(?:no )?(?:i am|im) not disabled$/.test(option);
        if(value==='Yes')return /^(?:yes )?i (?:have (?:a )?|identify as (?:a person|an individual) with (?:a )?)(?:disability|chronic condition)(?: or (?:a )?chronic condition)?$/.test(option);
      }
      if(key==='sponsorship'&&value==='No')return /^no i (?:do not|will not|dont|wont) (?:need|require)\b/.test(option);
      if(key==='location')return option.startsWith(value.toLowerCase()+' i ')&&!/citizen|authorized|visa|relocate/.test(option);
      return false;
    });
    return matches.length===1?matches[0]:null;
  }
  function focusAnswer(el,request,version){
    if(!request.inputToken)return true;
    el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    el.focus({preventScroll:true});
    return validRequest(request,version)&&el.isConnected&&document.activeElement===el&&
      !el.matches(':disabled')&&!describe(el).occupied;
  }
  async function answerQuestions(request){
    reset();
    const version=operation;
    for(const answer of request.answers){
      await checkBackground(request);
      if(!validRequest(request,version))throw Error('Application changed.');
      const el=elements.get(answer.id);
      if(!el||!controls().includes(el))continue;
      const field=describe(el);
      if(field.kind||field.label!==answer.label||field.occupied||field.status!=='manual')continue;
      const {key,value}=answer;
      const match=list=>questionMatch(key,value,list.map(node=>({node,text:node.textContent})),answer.regions)?.node;
      let retained;
      if(['radio','checkbox'].includes(el.type)){
        const group=el.closest('fieldset,[role="radiogroup"],[role="group"]');
        if(!group)continue;
        const peers=[...group.querySelectorAll('input[type="'+el.type+'"]')].filter(n=>n.closest('fieldset,[role="radiogroup"],[role="group"]')===group);
        if(peers.length<2||peers.some(n=>n.checked))continue;
        const optionValue=ashby&&key==='race'&&answer.nonHispanicAsian&&
          peers.some(node=>clean(node.labels?.[0]?.textContent)==='Asian (Not Hispanic or Latino)')?
          'Asian (Not Hispanic or Latino)':value;
        const hit=questionMatch(key,optionValue,peers.filter(n=>!n.disabled).map(node=>({node,text:node.labels?.[0]?.innerText||node.getAttribute('aria-label')})));
        if(!hit||(!groups&&hit.node!==el)||!focusAnswer(hit.node,request,version))continue;
        hit.node.click();
        retained=()=>hit.node.checked;
      }else if(el.tagName==='SELECT'){
        const option=match(enabledOptions(el).filter(n=>n.value));
        if(!option||el.multiple||!focusAnswer(el,request,version))continue;
        if(match(enabledOptions(el).filter(n=>n.value))!==option)continue;
        setText(el,option.value,!request.inputToken);
        if(request.inputToken&&document.activeElement===el)el.blur();
        retained=()=>el.value===option.value;
      }else if(ashby?.isCity(el)){
        if(key!=='city'||!await ashby.chooseCity(el,answer,{setText,optionsFor,match,pause,valid:()=>validRequest(request,version)}))continue;
        const chosen=el.value;
        retained=()=>!!chosen&&el.value===chosen;
      }else if(isCombo(el)){
        if(el.value||shell(el)?.querySelector('[class*="multiValue"],.select__multi-value'))continue;
        const box=shell(el);
        if(!focusAnswer(el,request,version))continue;
        if(!request.inputToken)el.focus({preventScroll:true});
        if(request.inputToken&&document.activeElement===el&&el.getAttribute('aria-expanded')!=='true'){
          await browserInput(request,version,'key',{key:'ArrowDown'});
          await pause(100);
          if(!validRequest(request,version)||document.activeElement!==el)continue;
        }
        const searchable=['city','residencyState','currency'].includes(key)&&el.tagName==='INPUT'&&!el.readOnly;
        if(el.getAttribute('aria-expanded')!=='true'){
          const toggle=shell(el)?.querySelector('button[aria-label="Toggle flyout"]');
          if(toggle)toggle.click();
          else {
            const control=box?.querySelector('.select__control,[class*="-control"]');
            control?.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0,cancelable:true}));
            if(!optionsFor(el).length&&el.getAttribute('aria-expanded')!=='true')
              for(const type of ['keydown','keyup'])el.dispatchEvent(new KeyboardEvent(type,{key:'ArrowDown',code:'ArrowDown',keyCode:40,which:40,bubbles:true}));
          }
        }
        // Search in short prefixes. Stop as soon as the actual city and region match.
        let query='',option=match(optionsFor(el));
        const current=()=>validRequest(request,version)&&document.activeElement===el&&!selected(el).token&&(el.value||'')===query;
        const letters=Array.from(value);
        const lengths=searchable?[...new Set([3,6,letters.length].map(n=>Math.min(n,letters.length)))]:[0];
        for(const length of lengths){
          if(option||!current())break;
          if(searchable){
            query=letters.slice(0,length).join('');
            setText(el,query,false);
          }
          const deadline=Date.now()+(searchable?(length===letters.length?4000:1200):2000);
          while(current()){
            option=match(optionsFor(el));
            if(option||Date.now()>=deadline)break;
            await pause(75);
          }
        }
        if(!current())continue;
        if(!option||!option.isConnected){
          if(searchable)setText(el,'',false);
          el.blur();continue;
        }
        if(request.inputToken){
          option.scrollIntoView({block:'nearest',inline:'nearest',behavior:'instant'});
          if(!current()||match(optionsFor(el))!==option)continue;
        }
        const text=clean(option.textContent);
        option.dispatchEvent(new MouseEvent('mousedown',{bubbles:true,button:0}));option.click();
        if(el.getAttribute('aria-expanded')==='true')el.blur();
        retained=()=>selected(el).text===text||[...shell(el).querySelectorAll('[class*="multiValue"],.select__multi-value')].some(n=>clean(n.textContent)===text);
      }else if(field.freeText||(key==='compensation'&&el.type==='number')){
        const specifyRole=key==='contractRole'&&value==='N/A'&&
          /please specify (?:your )?(?:current )?(?:role|title|position|job title)[.! *]*$/i.test(field.label);
        if(key!=='draft'&&!specifyRole&&/\b(details|describe your disability|please explain|please specify|if other|what kind|give examples)\b/i.test(field.label))continue;
        const text=value==='Decline'?'I prefer not to answer':value;
        if(el.maxLength>=0&&text.length>el.maxLength)continue;
        setText(el,text);
        retained=()=>el.value===text;
      }else continue;
      await pause(100);
      if(validRequest(request,version)&&el.isConnected&&retained()&&selected(el).token){
        filled.set(el,{owner:request.owner,question:true,value:value==='Decline'?'Prefer not to answer':value,token:selected(el).token});
      }
    }
    return scan();
  }
  function resumeInputs() {
    if(workable)return workable.resumeTargets();
    if(zoho)return zoho.resumeInputs();
    return roots().flatMap(form=>[...form.querySelectorAll('input[type="file"]')]).filter(el=>{
      if(jazz)return el.id==='resumator-resume-value'&&!el.disabled;
      if(ashby)return ashby.resume(el)&&!el.disabled&&visible(el.parentElement);
      const name=clean(label(el)+' '+el.name+' '+el.id).toLowerCase();
      return /resume|résumé|\bcv\b|curriculum vitae/.test(name) && !/cover|portfolio|photo/.test(name) &&
        !el.disabled && !el.closest('fieldset[disabled]') &&
        (visible(el)||[...el.labels||[]].some(visible)||visible(el.parentElement));
    });
  }
  function resumeWidgetState(){
    if(workable)return workable.uploadState();
    if(zoho)return zoho.uploadState();
    if(jazz)return {uploading:false,attached:roots().some(form=>!!form.querySelector('#resumator-resumetext-value')?.value.trim()||[...form.querySelectorAll('#resumator-two-stage-resume-toggle')].some(visible))};
    const widgets=roots().flatMap(form=>[...form.querySelectorAll(ashby?
      '[data-field-path="_systemfield_resume"]':'.file-upload[aria-labelledby="upload-label-resume"]')]).filter(visible);
    const uploading=widgets.some(box=>[...box.querySelectorAll('[role="progressbar"],[aria-busy="true"]')].some(visible));
    const attached=widgets.some(box=>ashby?
      [...box.querySelectorAll('span,a,div,button')].some(el=>visible(el)&&
        /^(?!(?:accepted|supported|allowed|upload|file types)\b).+\.(pdf|docx?|rtf|txt)$/i.test(el.innerText.trim()))&&!box.querySelector('[aria-invalid="true"],[data-highlight="negative"]'):
      [...box.querySelectorAll('.file-upload__filename')].some(el=>visible(el)&&clean(el.innerText)));
    return {uploading,attached};
  }
  function resumeScan() {
    reset();
    return {url:pageUrl,documentKey,...resumeWidgetState(),fields:resumeInputs().map(el=>{
      let id=ids.get(el);if(!id){id=String(++sequence);ids.set(el,id);elements.set(id,el);}
      return {id,label:label(el),accept:el.accept,filename:el.files?.[0]?.name||'',
        resumeWidget:el.id==='resume'&&!!el.closest('.file-upload[aria-labelledby="upload-label-resume"]')};
    })};
  }
  async function attachResume(request) {
    reset();
    const el=elements.get(request.id),file=request.file;
    if(request.url!==pageUrl||request.documentKey!==documentKey||!el||!resumeInputs().includes(el))throw Error('The resume field changed. Scan the page again.');
    if(jazz&&!visible(el)){
      const link=[...el.form.querySelectorAll('#resumator-choose-upload,#resumator-resume-switch-upload')].find(visible);
      if(!resumeWidgetState().attached&&link&&visible(link)){
        link.click();
        for(let i=0;i<20&&!visible(el);i++)await pause(75);
      }
      if(location.href!==request.url||!visible(el)||!resumeInputs().includes(el))
        throw Error('Choose Attach resume on ApplyToJob and press Apply again.');
    }
    const state=resumeWidgetState();
    if(state.uploading||state.attached||el.files?.length)throw Error('A file is already selected. Remove it on the page before attaching another.');
    const types=['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
    if(!file||!types.includes(file.mimeType)||typeof file.name!=='string'||!file.name||file.name.length>160||/[\\/\x00-\x1f]/.test(file.name)||typeof file.base64!=='string'||file.base64.length>7*1024*1024)throw Error('Invalid resume file.');
    const accept=(el.accept||'').toLowerCase().split(',').map(value=>value.trim()).filter(Boolean);
    if(accept.length&&!accept.some(value=>value==='*/*'||value===file.mimeType||value.endsWith('/*')&&file.mimeType.startsWith(value.slice(0,-1))||value.startsWith('.')&&file.name.toLowerCase().endsWith(value)))throw Error('This application does not accept the selected file type.');
    const raw=atob(file.base64);if(!raw.length||raw.length>5*1024*1024||raw.length!==file.size)throw Error('Invalid resume size.');
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0)),transfer=new DataTransfer();
    const upload=new File([bytes],file.name,{type:file.mimeType});
    transfer.items.add(upload);
    if(workable&&el.tagName==='BUTTON'){
      const version=operation;
      return workable.importResume(el,transfer,()=>validRequest(request,version),pause);
    }
    // File objects are immutable. A different object may have the same name and size.
    const verifySelection=()=>{
      if(el.files?.length!==1||el.files[0]!==upload)throw Error('Resume selection changed. Remove the file and retry Apply.');
    };
    const widget=el.closest('.file-upload');
    const form=ashby?el.closest('.ashby-application-form-container'):el.form;
    const labelId=widget?.getAttribute('aria-labelledby');
    if(widget?.querySelector('.file-upload__filename,[role="progressbar"]'))throw Error('A resume is already present or uploading. Check Resume/CV.');
    const parse=zoho?.isParser(el);
    el.files=transfer.files;
    verifySelection();
    el.dispatchEvent(new Event('input',{bubbles:true}));
    verifySelection();
    el.dispatchEvent(new Event('change',{bubbles:true}));
    if(parse)return zoho.waitForParse(file,()=>location.href===request.url&&documentKey===request.documentKey,pause);
    if(ashby)return ashby.checkUpload(el,file,()=>location.href===request.url&&documentKey===request.documentKey,pause);
    // Greenhouse unmounts the input while uploading. Follow the same resume
    // widget through its progress and filename states, even across a rerender.
    const deadline=Date.now()+45000;
    do {
      await pause(widget?200:350);
      if(location.href!==request.url||documentKey!==request.documentKey||!form?.isConnected)
        throw Error('The application changed. Check Resume/CV before retrying.');
      if(el.isConnected&&(!widget||el.files?.length))verifySelection();
      if(widget){
        const group=widget.isConnected?widget:labelId&&document.getElementById(labelId)?.closest('.file-upload');
        if(!group||!form.contains(group))continue;
        const problem=group.querySelector('[role="alert"],.error-message,.input-error,[aria-invalid="true"]');
        if(problem&&visible(problem))throw Error('Greenhouse rejected the resume. '+(clean(problem.innerText).slice(0,160)||'Check Resume/CV.'));
        if(group.querySelector('[role="progressbar"],.file-upload__progressbar'))continue;
        const filename=group.querySelector('.file-upload__filename');
        if(filename&&visible(filename)){
          if(![filename.textContent,filename.title,...Array.from(filename.children,n=>n.textContent)].some(value=>clean(value)===clean(file.name)))
            throw Error('Greenhouse shows a different resume. Check Resume/CV.');
          return {name:file.name,size:file.size,status:'attached'};
        }
        if(!el.isConnected&&group.querySelector('input[type="file"]'))throw Error('Greenhouse reset the upload. Check Resume/CV and attach the PDF from Downloads/Einer.');
        continue;
      }
      if(!el.isConnected||el.getAttribute('aria-invalid')==='true'||!el.checkValidity()||el.files?.[0]?.name!==file.name||el.files[0].size!==file.size)
        throw Error('Check the page to confirm whether its upload completed.');
      break;
    }while(Date.now()<deadline);
    if(widget)throw Error('Greenhouse has not confirmed the upload. Check Resume/CV before retrying. The PDF is in Downloads/Einer.');
    return {name:file.name,size:file.size,status:'selected'};
  }
  let submittedForm=null;
  function submitApplication(request){
    if(workable)throw Error('Review and submit on Workable.');
    if(zoho)throw Error('Review and submit on Zoho Recruit.');
    if(jazz)throw Error('Review and submit on ApplyToJob.');
    if(ashby)throw Error('Review and submit on Ashby.');
    reset();
    if(request.url!==pageUrl||request.documentKey!==documentKey)throw Error('The application changed. Reopen Einer.');
    const forms=roots().filter(visible);
    if(forms.length!==1)throw Error('Open one Greenhouse application.');
    const form=forms[0];
    if(submittedForm===form)
      throw Error('Submit was already clicked. Check Greenhouse before trying again.');
    if(form.querySelector('.file-upload [role="progressbar"],.file-upload__progressbar'))throw Error('Wait for the file upload to finish.');
    const missing=[];
    for(const group of form.querySelectorAll('.file-upload[aria-required="true"]')){
      if(visible(group)&&!group.querySelector('.file-upload__filename')&&!group.querySelector('input[type=file]')?.files.length&&!group.querySelector('textarea')?.value.trim())
        missing.push(clean(group.querySelector('.upload-label')?.textContent)||'Required attachment');
    }
    for(const el of controls().filter(el=>el.form===form&&!el.disabled)){
      const field=describe(el);
      if(field.missing||el.getAttribute('aria-invalid')==='true'||el.validity?.valid===false)missing.push(field.label);
    }
    for(const group of form.querySelectorAll('[role=group][aria-required=true],fieldset[aria-required=true],[role=radiogroup][aria-required=true]')){
      if(visible(group)&&group.querySelector('input[type=radio],input[type=checkbox]')&&!group.querySelector(':checked'))
        missing.push(clean(group.querySelector('legend')?.textContent)||'Required choice');
    }
    if(missing.length)throw Error('Complete or correct '+[...new Set(missing)].slice(0,4).join(', ')+'.');
    if(!form.reportValidity())throw Error('Complete the highlighted fields on Greenhouse.');
    const buttons=[...form.querySelectorAll('button,input[type=submit]')].filter(el=>el.form===form&&el.type==='submit'&&visible(el)&&/^(submit|submit application|submit your application)$/i.test(clean(el.innerText||el.value)));
    if(buttons.length!==1||buttons[0].disabled||buttons[0].getAttribute('aria-disabled')==='true')throw Error('Greenhouse Submit is unavailable. Check the form.');
    const context={email:form.querySelector('#email,[name="job_application[email]"]')?.value.trim()||'',company:document.title.match(/\bat\s+(.+?)\s*$/i)?.[1]?.trim()||''};
    submittedForm=form;
    // A visible validation rejection permits a later explicit retry.
    const retry=()=>{if(submittedForm===form)submittedForm=null;};
    form.addEventListener('invalid',retry,{capture:true,once:true});
    const observer=new MutationObserver(()=>{
      if([...form.querySelectorAll('[aria-invalid="true"],.error-message:not(:empty)')].some(visible)){
        retry();observer.disconnect();
      }
    });
    observer.observe(form,{attributes:true,childList:true,subtree:true,attributeFilter:['aria-invalid']});
    setTimeout(()=>{observer.disconnect();form.removeEventListener('invalid',retry,true);},20000);
    buttons[0].click();
    return context;
  }
  globalThis.einerGreenhouse = {elementFor:id=>elements.get(id),scan,fill,prepareEducation,run,answerQuestions,resumeScan,attachResume,submitApplication,version:'forms-v35'};
})();
