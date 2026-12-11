// Isolated-world helpers. Reads/fills only a visible Greenhouse application-code prompt.
(() => {
 if(globalThis.einerVerification)return;
 const hosts=new Set(['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io']);
 let key=crypto.randomUUID(),observed='',since=0,inputs=[];
 const visible=el=>el.isConnected&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden'&&!el.closest('[hidden],[aria-hidden="true"],[inert]');
 function scan(){
  if(location.protocol!=='https:'||!hosts.has(location.hostname))return null;
  const candidates=[...document.querySelectorAll('input')].filter(el=>{
   if(!visible(el)||el.disabled||el.readOnly||!['text','tel','number',''].includes(el.type))return false;
   const group=el.closest('fieldset,[role="group"],[class*="security-code"],[class*="verification-code"],[class*="otp"]');
   const description=[el.name,el.id,el.getAttribute('aria-label'),el.placeholder,...[...el.labels||[]].map(l=>l.textContent),group?.getAttribute('aria-label'),group?.textContent].join(' ');
   return el.autocomplete==='one-time-code'||/security[\s_-]*code|verification[\s_-]*code|\botp\b/i.test(description);
  });
  if(!(candidates.length===1&&candidates[0].maxLength!==1)&&!(candidates.length===8&&candidates.every(el=>el.maxLength===1)))return null;
  if(candidates.length!==inputs.length||candidates.some((el,index)=>el!==inputs[index]))key=crypto.randomUUID();
  inputs=candidates;
  const company=(document.title.match(/\bat\s+(.+?)\s*$/i)?.[1]||'').trim();
  const email=(document.querySelector('#email,[name="job_application[email]"]')?.value||document.body.innerText.match(/(?:sent to|sent a code to)\s+([A-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i)?.[1]||'').trim();
  const identity=JSON.stringify([location.href,company,email]);
  if(observed!==identity){observed=identity;since=Date.now()/1000;}
  return {url:location.href,key,identity,company,email,since,existing:candidates.some(el=>el.value!=='')};
 }
 function fill(request){
  const current=scan();
  if(!current||current.url!==request.url||current.key!==request.key||current.identity!==request.identity||current.existing)throw Error('The verification prompt changed or already contains a code. Review the page.');
  if(!/^[A-Za-z0-9]{8}$/.test(request.code))throw Error('Unsupported verification code. Enter it manually.');
  const targets=[...inputs];
  if(targets.length===1&&targets[0].maxLength>0&&targets[0].maxLength<8)throw Error('Unexpected verification field length.');
  const setter=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
  targets.forEach((el,index)=>{
   if(!el.isConnected)throw Error('The verification prompt changed. Review the page.');
   setter.call(el,targets.length===1?request.code:request.code[index]);
   el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
  });
  if(targets.map(el=>el.value).join('')!==request.code)throw Error('The page did not keep the code. Enter it manually.');
  return {filled:true};
 }
 globalThis.einerVerification={scan,fill};
})();
