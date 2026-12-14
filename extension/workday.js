// Only hosted Workday job details and their application entry menu.
export function workdayPosting(url){
 if(!url)return '';
 const page=new URL(url);
 if(page.protocol!=='https:'||!page.hostname.endsWith('.myworkdayjobs.com'))return '';
 const path=page.pathname.replace(/\/+$/,'').replace(/\/apply$/i,'');
 if(!/\/job\/[^/]+(?:\/[^/]+)*$/i.test(path)||/\/apply(?:\/|$)/i.test(path))return '';
 return page.origin+path;
}

// Allow Apply to resume on a job-specific application page.
export function workdayEntry(url){
 if(!url)return '';
 const page=new URL(url);
 page.pathname=page.pathname.replace(/\/apply\/(?:applyManually|autofillWithResume|autofillFromResume|useMyResume|autofill)\/?$/i,'');
 return workdayPosting(page.href);
}

// Workday sometimes inserts a locale and a location folder when opening Apply.
// Require the identical career site and full posting slug, including requisition.
export function sameWorkdayJob(posting,url){
 const entry=workdayEntry(url);
 if(!entry||!posting)return false;
 if(entry===posting)return true;
 const a=new URL(posting),b=new URL(entry);
 const parts=page=>page.pathname.replace(/^\/[a-z]{2}-[A-Z]{2}\//,'/').split('/job/');
 const [site,left]=parts(a),[other,right]=parts(b);
 if(a.origin!==b.origin||site!==other||!left||!right)return false;
 const slug=left.split('/').at(-1);
 return left===right||(/_[a-z]*\d[\w-]*$/i.test(slug)&&slug===right.split('/').at(-1)&&(left===slug||right===slug));
}

// Only follow registration routes on the same posting or the same career site.
export function workdayRegistrationRoute(posting,url){
 if(!posting||!url)return false;
 const page=new URL(url),job=new URL(posting);
 if(page.origin!==job.origin)return false;
 const path=page.pathname.replace(/\/+$/,'');
 const site=job.pathname.split('/job/')[0];
 return sameWorkdayJob(posting,url)||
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
 const rendered=el=>!!el.getClientRects().length&&getComputedStyle(el).visibility==='visible'&&
  !el.closest('[hidden],[aria-hidden="true"],[inert]');
 const visible=el=>rendered(el)&&!el.closest('[aria-disabled="true"],:disabled');
 const clean=text=>(text||'').trim().replace(/\s+/g,' ').toLowerCase();
 // The caller clicks the marked control.
 const mark=(el,result)=>{el.setAttribute('data-einer-tap','');return result;};
 const root=globalThis.einerWorkdayForm?.accountArea()||document;
 const controls=[...root.querySelectorAll('button,a,[role="button"],[role="menuitem"],[role="link"],[data-automation-id="createAccountLink"],[data-automation-id="autofillWithResume"],[data-automation-id="autofillFromResume"],[data-automation-id="jobPostingApplyButton"]')]
  .filter(el=>visible(el)&&!el.matches('button[type="submit"],form button:not([type])')&&
   (!el.href||new URL(el.href,location.href).origin===location.origin));
 const matches=(el,label)=>[el.innerText,el.getAttribute('aria-label'),el.querySelector('h2,h3,h4,strong')?.innerText]
  .some(text=>clean(text)===label);
 // Workday may disable Create Account until the notice is acknowledged.
 // A disabled submit button still identifies the form, but cannot be clicked.
 const passwords=[...root.querySelectorAll('input[type="password"]')].filter(rendered);
 const registration=[...root.querySelectorAll('[data-automation-id="createAccountSubmitButton"],[data-automation-id="verifyPassword"]')].some(rendered);
 const blocked=[...document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"]')].some(el=>
  rendered(el)&&!el.querySelector('input[type="password"]')&&/privacy (?:notice|policy)|data protection/i.test(el.innerText)&&
  el.querySelector('input[type="checkbox"],[role="checkbox"]'));
 if(blocked)return 'privacy';
 if(registration||passwords.length>=2){
  const privacy=[...document.querySelectorAll('[role="dialog"],form')].some(el=>rendered(el)&&
   /privacy (?:notice|policy)|data (?:privacy|protection)/i.test(el.innerText)&&
   el.querySelector('input[type="checkbox"],[role="checkbox"]'));
  if(privacy&&(passwords.length<2||passwords.some(el=>!visible(el)||el.readOnly)))return 'privacy';
  if(passwords.length<2||passwords.some(el=>!visible(el)))return 'waiting';
  const area=passwords[0].closest('form,[role="dialog"]')||document;
  if(passwords.length!==2||!area.contains(passwords[1])||
     passwords.some(el=>el.autocomplete==='current-password'||el.readOnly))return 'review';
  // A direct visit has no preceding Create Account click. Some tenants use
  // a plain submit button without Workday's registration identifiers.
  const createButton=[...area.querySelectorAll('button,[role="button"]')].some(el=>
   rendered(el)&&matches(el,'create account')&&!el.matches('[data-automation-id="createAccountLink"]'));
  const refs=(passwords[1].getAttribute('aria-labelledby')||'').split(/\s+/).map(id=>document.getElementById(id)?.textContent);
  const confirmation=[passwords[1].getAttribute('aria-label'),...refs,...[...passwords[1].labels||[]].map(el=>el.textContent)]
   .some(text=>/^(verify|confirm|repeat) (new )?password$/.test(clean(text).replace(/\s*\*$/,'')));
  const creating=registration||phase==='creating'||passwords.every(el=>el.autocomplete==='new-password')||
   (createButton&&confirmation);
  if(!creating)return 'review';
  return 'register';
 }
 if(phase==='creating')return 'waiting';
 // The job page can still expose sign-in controls behind the Apply menu.
 // Wait for the résumé choice after opening it, even across a URL update.
 if(!passwords.length){
  const autofill=controls.find(el=>['autofillWithResume','autofillFromResume'].includes(el.dataset.automationId)||
   [el.innerText,el.getAttribute('aria-label'),el.querySelector('h2,h3,h4,strong')?.innerText].some(text=>
    /^auto[ -]?fill (with|from) (my )?resume$/.test(clean(text).normalize('NFD').replace(/[\u0300-\u036f]/g,''))));
  if(autofill&&phase!=='autofill'&&phase!=='email')return mark(autofill,'autofill');
  const emailOptions=controls.filter(el=>matches(el,'sign in with email')||matches(el,'sign in with e-mail')||matches(el,'sign in with email address'));
  const posting=controls.find(el=>el.dataset.automationId==='jobPostingApplyButton'&&matches(el,'apply'));
  if(posting&&!emailOptions.some(el=>el.closest('[role="dialog"]'))){
   if(phase==='initial')return mark(posting,'opened');
   if(phase==='opened')return 'waiting';
  }
  if(emailOptions.length){
   // The chooser can stay visible while the email sign-in panel mounts.
   if(phase==='email'||emailOptions.length!==1)return 'waiting';
   return mark(emailOptions[0],'email');
  }
 }
 if(passwords.length||root!==document||phase==='autofill'||phase==='email'||phase==='opened'){
  // Never activate a form submit control, even when its text is identical.
  const links=controls.filter(el=>matches(el,'create account')&&
   (el.matches('a,[role="link"],[data-automation-id="createAccountLink"]')||
    (passwords.length===1&&el.matches('button[type="button"]')))&&
   !/submit/i.test(el.dataset.automationId||''));
  if(links.length===1)return mark(links[0],'creating');
  return document.querySelector('[data-automation-id="applicationForm"]')?'continue':'waiting';
 }
 if(document.querySelector('input[type="password"]')||document.querySelector('[data-automation-id="applicationForm"]'))return 'continue';
 if(phase==='initial'){
  const apply=controls.find(el=>matches(el,'apply'));
  if(apply)return mark(apply,'opened');
 }
 return 'waiting';
}
