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

// Injected into the top document. A separate invocation is used after Apply
// because some tenants replace the document before showing the menu.
export function chooseWorkdayAction(expected,phase,email){
 if(location.href!==expected||document.visibilityState!=='visible')return 'changed';
 const visible=el=>!!el.getClientRects().length&&getComputedStyle(el).visibility==='visible'&&
  !el.closest('[hidden],[aria-hidden="true"],[inert],[aria-disabled="true"],:disabled');
 const clean=text=>(text||'').trim().replace(/\s+/g,' ').toLowerCase();
 const controls=[...document.querySelectorAll('button,a,[role="button"],[role="menuitem"],[role="link"],[data-automation-id="createAccountLink"],[data-automation-id="applyManually"],[data-automation-id="jobPostingApplyButton"]')]
  .filter(el=>visible(el)&&!el.matches('button[type="submit"],form button:not([type])')&&
   (!el.href||new URL(el.href,location.href).origin===location.origin));
 const matches=(el,label)=>[el.innerText,el.getAttribute('aria-label'),el.querySelector('h2,h3,h4,strong')?.innerText]
  .some(text=>clean(text)===label);
 const passwords=[...document.querySelectorAll('input[type="password"]')].filter(visible);
 const registration=passwords.length>=2||[...document.querySelectorAll('[data-automation-id="createAccountSubmitButton"],[data-automation-id="verifyPassword"]')].some(visible);
 if(registration){
  const area=passwords[0]?.closest('form,[role="dialog"]')||document;
  const inputs=[...area.querySelectorAll('input[type="email"],input[autocomplete="email"],input[data-automation-id="email"],input[data-automation-id="emailAddress"]')]
   .filter(el=>visible(el)&&!el.readOnly&&['email','text'].includes(el.type));
  if(!email||inputs.length!==1||inputs[0].value)return 'register';
  const input=inputs[0];
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,email);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new Event('change',{bubbles:true}));
  return 'register';
 }
 if(phase==='creating')return 'waiting';
 if(!passwords.length){
  const emailOptions=controls.filter(el=>matches(el,'sign in with email')||matches(el,'sign in with e-mail'));
  if(emailOptions.length){
   // The chooser can stay visible while the email sign-in panel mounts.
   if(phase==='email'||emailOptions.length!==1)return 'waiting';
   emailOptions[0].click();
   return 'email';
  }
 }
 if(passwords.length||phase==='manual'||phase==='email'){
  // Never activate a form submit control, even when its text is identical.
  const links=controls.filter(el=>matches(el,'create account')&&
   (el.matches('a,[role="link"],[data-automation-id="createAccountLink"]')||
    (passwords.length===1&&el.matches('button[type="button"]')&&!el.closest('form')))&&
   !/submit/i.test(el.dataset.automationId||''));
  if(links.length===1){links[0].click();return 'creating';}
  return document.querySelector('[data-automation-id="applicationForm"]')?'continue':'waiting';
 }
 const manual=controls.find(el=>matches(el,'apply manually')||el.dataset.automationId==='applyManually');
 if(manual){manual.click();return 'manual';}
 if(document.querySelector('input[type="password"]')||document.querySelector('[data-automation-id="applicationForm"]'))return 'continue';
 if(phase==='initial'){
  const apply=controls.find(el=>el.dataset.automationId==='jobPostingApplyButton'&&matches(el,'apply'))||
   controls.find(el=>matches(el,'apply'));
  if(apply){apply.click();return 'opened';}
 }
 return 'waiting';
}
