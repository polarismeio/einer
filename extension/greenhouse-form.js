// Runs in the extension's isolated world. No page messages, submissions or uploads.
(() => {
  if (globalThis.einerGreenhouse) return;
  const hosts = new Set(['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io']);
  let pageUrl = '', documentKey = '', sequence = 0, elements = new Map(), ids = new WeakMap(), filled = new WeakMap();
  function reset() {
    if (pageUrl === location.href) return;
    pageUrl = location.href; documentKey = crypto.randomUUID(); sequence = 0;
    elements = new Map(); ids = new WeakMap(); filled = new WeakMap();
  }
  function visible(el) {
    const css = getComputedStyle(el);
    return el.isConnected && (!el.checkVisibility || el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) && el.getClientRects().length > 0 && css.visibility !== 'hidden' && css.display !== 'none' && css.opacity !== '0' && !el.closest('[hidden],[aria-hidden="true"],[inert]');
  }
  const clean = s => (s || '').replace(/\s+/g,' ').trim();
  function label(el) {
    const refs = (el.getAttribute('aria-labelledby') || '').split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ');
    const own = clean([...el.labels || []].map(l => l.textContent).join(' ') || refs || el.getAttribute('aria-label') || el.getAttribute('placeholder'));
    const legend = clean(el.closest('fieldset')?.querySelector('legend')?.textContent);
    return clean((['radio','checkbox'].includes(el.type) && legend ? legend + ' — ' : '') + (own || el.name || el.id || 'Unlabelled field')).slice(0,500);
  }
  function kind(el, title) {
    const normalized = title.toLowerCase().replace(/\*/g,'').replace(/\s*\((?:required|optional)\)\s*/g,'').replace(/[:\s]+$/g,'').trim();
    const names = {
      'first name':'firstName','given name':'firstName','last name':'lastName','family name':'lastName','surname':'lastName',
      'full name':'fullName','name':'fullName','email':'email','email address':'email','phone':'phone','phone number':'phone','mobile phone':'phone',
      'linkedin':'linkedinUrl','linkedin profile':'linkedinUrl','linkedin url':'linkedinUrl','linkedin profile url':'linkedinUrl',
      'website':'website','portfolio':'website','website or portfolio link':'website','website url':'website','github':'github','github url':'github',
      'location':'location','current location':'location','location (city)':'location',
    };
    if (names[normalized]) return names[normalized];
    // Legacy Greenhouse controls sometimes omit labels but retain standard identifiers.
    if (!el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby')) {
      const key = (el.name || el.id).replace(/^job_application\[|\]$/g,'');
      return {first_name:'firstName',last_name:'lastName',email:'email',phone:'phone'}[key] || '';
    }
    return '';
  }
  function roots() {
    if (!hosts.has(location.hostname)) return [];
    return [...document.querySelectorAll('form')].filter(form =>
      form.id === 'application-form' || form.id === 'application_form' || form.id === 'job_application' ||
      (form.querySelector('#first_name,[name="job_application[first_name]"]') && form.querySelector('#email,[name="job_application[email]"]')));
  }
  function controls() {
    return [...new Set(roots().flatMap(form => [...form.querySelectorAll('input,textarea,select,[role="combobox"]')]))].filter(el =>
      !['hidden','file','password','submit','reset','button','image'].includes(el.type) && visible(el) &&
      // React-select uses an unlabelled proxy input to implement native required validation.
      !(!el.id && !el.name && !el.labels?.length && el.closest('[class*="select-shell"]') && el.getAttribute('role') !== 'combobox') &&
      !(el.getAttribute('role') === 'combobox' && el.querySelector('input[role="combobox"]')));
  }
  function describe(el) {
    let id = ids.get(el); if (!id) { id = String(++sequence); ids.set(el,id); elements.set(id,el); }
    const title = label(el), key = kind(el,title);
    const automatic = Boolean(key && el.tagName === 'INPUT' && ['text','email','tel','url'].includes(el.type) && el.getAttribute('role') !== 'combobox' && !el.getAttribute('aria-autocomplete'));
    const unavailable = el.disabled || el.readOnly;
    const own = filled.get(el);
    const valid = (!el.validity || el.validity.valid) && el.getAttribute('aria-invalid') !== 'true';
    const success = Boolean(own && el.value === own.value && valid);
    const occupied = el.type === 'checkbox' || el.type === 'radio' ? el.checked : Boolean(el.value);
    return {id,label:title.replace(/\*+\s*$/,''),kind:key,required:el.required || el.getAttribute('aria-required') === 'true' || /\*/.test(title),
      automatic:automatic && !unavailable,status:success?'filled':unavailable?'unavailable':!automatic?'manual':own && el.value===own.value?'failed':occupied?'existing':'empty',
      owner:success?own.owner:'',filledValue:success?own.value:'',
      message:unavailable?'Unavailable on this page':!automatic?'Complete on the job page':occupied&&!success?'Existing value preserved':''};
  }
  function scan() {
    reset();
    const fields = controls().map(describe);
    const children = [...document.querySelectorAll('iframe[src]')].filter(visible).flatMap(frame => {
      try { const url = new URL(frame.src); return ['http:','https:'].includes(url.protocol) ? [url.href] : []; } catch {return [];}
    });
    const frames = children.filter(url => { const parsed = new URL(url); return parsed.protocol === 'https:' && hosts.has(parsed.hostname); });
    return {documentKey,url:pageUrl,supported:hosts.has(location.hostname),fields,frames,children};
  }
  async function fill(request) {
    reset();
    if (request.documentKey !== documentKey || request.url !== pageUrl) throw new Error('The application changed. Scan its fields again.');
    const available = new Set(controls());
    for (const item of request.fields || []) {
      if (location.href !== pageUrl) break;
      const el = elements.get(item.id);
      if (!el || !available.has(el) || !visible(el) || !describe(el).automatic || typeof item.value !== 'string' || !item.value.trim() || item.value.length > 2048) continue;
      const own = filled.get(el);
      if (el.value && (!own || el.value !== own.value)) continue;
      if (el.maxLength >= 0 && item.value.length > el.maxLength) continue;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
      setter.call(el,item.value);
      filled.set(el,{value:item.value,owner:request.owner});
      el.dispatchEvent(new Event('input',{bubbles:true}));
      el.dispatchEvent(new Event('change',{bubbles:true}));
      el.dispatchEvent(new FocusEvent('blur',{bubbles:false}));
      el.dispatchEvent(new FocusEvent('focusout',{bubbles:true}));
    }
    // React and native validation must retain the entered value before reporting success.
    await new Promise(resolve => setTimeout(resolve,500));
    return scan();
  }
  globalThis.einerGreenhouse = {scan,fill};
})();
