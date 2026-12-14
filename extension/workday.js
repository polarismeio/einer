// Only hosted Workday job details and their application entry menu.
export function workdayPosting(url){
 if(!url)return '';
 const page=new URL(url);
 if(page.protocol!=='https:'||!page.hostname.endsWith('.myworkdayjobs.com'))return '';
 const path=page.pathname.replace(/\/+$/,'').replace(/\/apply$/i,'');
 if(!/\/job\/[^/]+(?:\/[^/]+)*$/i.test(path)||/\/apply(?:\/|$)/i.test(path))return '';
 return page.origin+path;
}

// Injected into the top document. A separate invocation is used after Apply
// because some tenants replace the document before showing the menu.
export function chooseWorkdayAction(expected,opened){
 if(location.href!==expected||document.visibilityState!=='visible')return 'changed';
 const visible=el=>!!el.getClientRects().length&&getComputedStyle(el).visibility==='visible'&&
  !el.closest('[hidden],[aria-hidden="true"],[inert],[aria-disabled="true"],:disabled');
 const clean=text=>(text||'').trim().replace(/\s+/g,' ').toLowerCase();
 const controls=[...document.querySelectorAll('button,a,[role="button"],[role="menuitem"],[data-automation-id="applyManually"],[data-automation-id="jobPostingApplyButton"]')]
  .filter(el=>visible(el)&&!el.matches('button[type="submit"],form button:not([type])')&&
   (!el.href||new URL(el.href,location.href).origin===location.origin));
 const matches=(el,label)=>[el.innerText,el.getAttribute('aria-label'),el.querySelector('h2,h3,h4,strong')?.innerText]
  .some(text=>clean(text)===label);
 const manual=controls.find(el=>matches(el,'apply manually')||el.dataset.automationId==='applyManually');
 if(manual){manual.click();return 'manual';}
 if(document.querySelector('input[type="password"]')||document.querySelector('[data-automation-id="applicationForm"]'))return 'continue';
 if(!opened){
  const apply=controls.find(el=>el.dataset.automationId==='jobPostingApplyButton'&&matches(el,'apply'))||
   controls.find(el=>matches(el,'apply'));
  if(apply){apply.click();return 'opened';}
 }
 return 'waiting';
}
