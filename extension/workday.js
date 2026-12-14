// Only hosted Workday job details and their application entry menu.
export function workdayPosting(url){
 if(!url)return '';
 const page=new URL(url);
 if(page.protocol!=='https:'||!page.hostname.endsWith('.myworkdayjobs.com'))return '';
 const path=page.pathname.replace(/\/+$/,'').replace(/\/apply$/i,'');
 if(!/\/job\/[^/]+(?:\/[^/]+)*$/i.test(path)||/\/apply(?:\/|$)/i.test(path))return '';
 return page.origin+path;
}

// Allow Apply to resume on a job-specific manual application page.
export function workdayEntry(url){
 if(!url)return '';
 const page=new URL(url);
 page.pathname=page.pathname.replace(/\/apply\/applyManually\/?$/i,'');
 return workdayPosting(page.href);
}

// Only follow registration routes on the same posting or the same career site.
export function workdayRegistrationRoute(posting,url){
 if(!posting||!url)return false;
 const page=new URL(url),job=new URL(posting);
 if(page.origin!==job.origin)return false;
 const path=page.pathname.replace(/\/+$/,'');
 const site=job.pathname.split('/job/')[0];
 return workdayEntry(url)===posting||
  [site+'/login',site+'/createAccount'].includes(path);
}

// The server picks the link from Gmail; open it only on this employer's Workday.
export function workdayActivationLink(posting,link){
 try{
  const page=new URL(link),job=new URL(posting);
  return page.origin===job.origin&&!page.username&&!page.password&&/\/(activat|verif)/i.test(page.pathname)?page.href:'';
 }catch{return '';}
}

// Injected into the top document. A separate invocation is used after Apply
// because some tenants replace the document before showing the menu.
export function chooseWorkdayAction(expected,phase){
 if(location.href!==expected||document.visibilityState!=='visible')return 'changed';
 const visible=el=>!!el.getClientRects().length&&getComputedStyle(el).visibility==='visible'&&
  !el.closest('[hidden],[aria-hidden="true"],[inert],[aria-disabled="true"],:disabled');
 const clean=text=>(text||'').trim().replace(/\s+/g,' ').toLowerCase();
 // The caller clicks the marked control.
 const mark=(el,result)=>{el.setAttribute('data-einer-tap','');return result;};
 const controls=[...document.querySelectorAll('button,a,[role="button"],[role="menuitem"],[role="link"],[data-automation-id="createAccountLink"],[data-automation-id="applyManually"],[data-automation-id="jobPostingApplyButton"]')]
  .filter(el=>visible(el)&&!el.matches('button[type="submit"],form button:not([type])')&&
   (!el.href||new URL(el.href,location.href).origin===location.origin));
 const matches=(el,label)=>[el.innerText,el.getAttribute('aria-label'),el.querySelector('h2,h3,h4,strong')?.innerText]
  .some(text=>clean(text)===label);
 const passwords=[...document.querySelectorAll('input[type="password"]')].filter(visible);
 const registration=[...document.querySelectorAll('[data-automation-id="createAccountSubmitButton"],[data-automation-id="verifyPassword"]')].some(visible);
 if(registration||passwords.length>=2){
  if(passwords.length<2)return 'waiting';
  const area=passwords[0].closest('form,[role="dialog"]')||document;
  if(passwords.length!==2||!area.contains(passwords[1])||
     passwords.some(el=>el.autocomplete==='current-password'||el.readOnly))return 'review';
  const creating=registration||phase==='creating'||passwords.every(el=>el.autocomplete==='new-password');
  if(!creating)return 'review';
  return 'register';
 }
 if(phase==='creating')return 'waiting';
 if(!passwords.length){
  const emailOptions=controls.filter(el=>matches(el,'sign in with email')||matches(el,'sign in with e-mail')||matches(el,'sign in with email address'));
  if(emailOptions.length){
   // The chooser can stay visible while the email sign-in panel mounts.
   if(phase==='email'||emailOptions.length!==1)return 'waiting';
   return mark(emailOptions[0],'email');
  }
 }
 if(passwords.length||phase==='manual'||phase==='email'){
  // Never activate a form submit control, even when its text is identical.
  const links=controls.filter(el=>matches(el,'create account')&&
   (el.matches('a,[role="link"],[data-automation-id="createAccountLink"]')||
    (passwords.length===1&&el.matches('button[type="button"]')&&!el.closest('form')))&&
   !/submit/i.test(el.dataset.automationId||''));
  if(links.length===1)return mark(links[0],'creating');
  return document.querySelector('[data-automation-id="applicationForm"]')?'continue':'waiting';
 }
 const manual=controls.find(el=>matches(el,'apply manually')||el.dataset.automationId==='applyManually');
 if(manual)return mark(manual,'manual');
 if(document.querySelector('input[type="password"]')||document.querySelector('[data-automation-id="applicationForm"]'))return 'continue';
 if(phase==='initial'){
  const apply=controls.find(el=>el.dataset.automationId==='jobPostingApplyButton'&&matches(el,'apply'))||
   controls.find(el=>matches(el,'apply'));
  if(apply)return mark(apply,'opened');
 }
 return 'waiting';
}

// Runs in the current registration document. Scans are read-only.
export function workdayNotice(url,email){
 if(window!==top||location.href!==url||location.protocol!=='https:'||
    !location.hostname.endsWith('.myworkdayjobs.com')||!email||document.hidden)return;
 const visible=el=>el.getClientRects().length&&getComputedStyle(el).visibility==='visible';
 const passwords=[...document.querySelectorAll('input[type=password]')].filter(visible);
 if(passwords.length!==2)return;
 const area=passwords[0].closest('form,[role=dialog]')||document;
 if(!area.contains(passwords[1]))return;
 const emails=[...area.querySelectorAll('input[type=email],input[autocomplete=email],input[data-automation-id=email],input[data-automation-id=emailAddress]')].filter(visible);
 if(emails.length!==1||emails[0].value.trim().toLowerCase()!==email.trim().toLowerCase())return;
 const boxes=[...area.querySelectorAll('input[type=checkbox],[role=checkbox]')].filter(box=>{
  const labels=[...(box.labels||[]),...(box.getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)).filter(Boolean)];
  if(!visible(box)&&!labels.some(visible))return false;
  const names=[box.getAttribute('aria-label'),...labels.map(el=>el.textContent)].filter(Boolean);
  if(!names.length)names.push(box.textContent);
  return names.every(name=>/^(?:yes, )?i (?:have read|acknowledge|accept|agree to)(?: and (?:accept|agree to|acknowledge|understood))? (?:the )?(?:[\w'’]+ )?privacy (?:notice|policy|statement)\s*[.*]?$/i.test(name.trim().replace(/\s+/g,' ')));
 });
 if(boxes.length!==1)return;
 const [box]=boxes;
 const checked=()=>box.matches('input')?box.checked:box.getAttribute('aria-checked')==='true';
 if(checked())return 'checked';
 if(box.matches(':disabled,[aria-disabled=true]')||box.indeterminate||
    (!box.matches('input')&&box.getAttribute('aria-checked')!=='false'))return;
 box.setAttribute('data-einer-tap','');
 return 'available';
}
