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
export async function chooseWorkdayAction(expected,phase,email){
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
 const registration=[...document.querySelectorAll('[data-automation-id="createAccountSubmitButton"],[data-automation-id="verifyPassword"]')].some(visible);
 if(registration||passwords.length>=2){
  if(passwords.length<2)return 'waiting';
  const area=passwords[0].closest('form,[role="dialog"]')||document;
  if(passwords.length!==2||!area.contains(passwords[1])||
     passwords.some(el=>el.autocomplete==='current-password'||el.readOnly))return 'review';
  const creating=registration||phase==='creating'||passwords.every(el=>el.autocomplete==='new-password');
  if(!creating)return 'review';
  const inputs=[...area.querySelectorAll('input[type="email"],input[autocomplete="email"],input[data-automation-id="email"],input[data-automation-id="emailAddress"]')]
   .filter(el=>visible(el)&&!el.readOnly&&['email','text'].includes(el.type));
  if(inputs.length!==1||!email)return 'review';
  const input=inputs[0];
  if(input.value&&input.value.trim().toLowerCase()!==email.toLowerCase())return 'review';
  const set=(el,value)=>{
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,value);
   el.dispatchEvent(new Event('input',{bubbles:true}));
   el.dispatchEvent(new Event('change',{bubbles:true}));
  };
  if(!input.value)set(input,email);
  if(passwords.some(el=>el.value||!el.isConnected)||!input.checkValidity())return 'review';
  // Generate inside the isolated page context. Only a status crosses the extension boundary.
  const groups=['ABCDEFGHJKLMNPQRSTUVWXYZ','abcdefghijkmnopqrstuvwxyz','23456789','!@#$%'];
  const limit=Math.min(...passwords.map(el=>el.maxLength<0?128:el.maxLength));
  const size=Math.max(20,...passwords.map(el=>el.minLength));
  if(limit<16||size>128||passwords.some(el=>el.minLength>limit))return 'review';
  const index=n=>{
   const byte=new Uint8Array(1);
   do{crypto.getRandomValues(byte);}while(byte[0]>=256-256%n);
   return byte[0]%n;
  };
  const alphabet=groups.join('');
  const chars=groups.map(group=>group[index(group.length)]);
  while(chars.length<Math.min(limit,size))chars.push(alphabet[index(alphabet.length)]);
  for(let i=chars.length-1;i>0;i--){
   const j=index(i+1);
   [chars[i],chars[j]]=[chars[j],chars[i]];
  }
  const generated=chars.join('');
  for(const field of passwords){
   if(!field.isConnected||field.value||location.href!==expected)return 'review';
   set(field,generated);
  }
  await new Promise(resolve=>setTimeout(resolve,250));
  return passwords.every(el=>el.isConnected&&el.value===generated&&el.validity.valid&&el.getAttribute('aria-invalid')!=='true')?'register':'review';
 }
 if(phase==='creating')return 'waiting';
 if(!passwords.length){
  const emailOptions=controls.filter(el=>matches(el,'sign in with email')||matches(el,'sign in with e-mail')||matches(el,'sign in with email address'));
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

// Runs in the current registration document. Scans are read-only.
export async function workdayNotice(url,email,confirm=false){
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
  return names.every(name=>/^i have read the privacy notice\s*[.*]?$/i.test(name.trim().replace(/\s+/g,' ')));
 });
 if(boxes.length!==1)return;
 const [box]=boxes;
 const checked=()=>box.matches('input')?box.checked:box.getAttribute('aria-checked')==='true';
 if(checked())return 'checked';
 if(box.matches(':disabled,[aria-disabled=true]')||box.indeterminate||
    (!box.matches('input')&&box.getAttribute('aria-checked')!=='false'))return;
 if(!confirm)return 'available';
 box.click();
 await new Promise(resolve=>setTimeout(resolve,150));
 return box.isConnected&&checked()?'checked':'review';
}
