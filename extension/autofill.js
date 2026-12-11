import {listProfiles} from './store.js';
import {requireAccess} from './backend.js';

export function profileValues(profile = {}) {
  const fullName = (profile.name || profile.linkedin?.fullName || '').trim();
  const parts = fullName.split(/\s+/);
  return {fullName, firstName:parts[0] || '', lastName:parts.slice(1).join(' '),
    email:profile.email || '', phone:profile.phone || '', linkedinUrl:profile.linkedinUrl || '',
    location:profile.location || '', website:profile.website || '', github:profile.github || ''};
}

export function setupAutofill({getTabId,hasAccess,getAttachedProfile}) {
  const $ = id => document.getElementById(id);
  let generation=0, profiles=[], snapshots=[], currentUrl='', scanning=false, filling=false, loaded=false;
  let drafts=new Map(), permissions=[], signature='';
  const selected=() => profiles.find(p=>p.id===$('fill-profile').value);
  function reset() {
    generation++; profiles=[]; snapshots=[]; drafts.clear(); currentUrl=''; signature=''; loaded=false; permissions=[];
    $('fill-profile').replaceChildren(); $('form-fields').replaceChildren(); $('fill-fields').disabled=true;
    $('enable-form').hidden=true; $('form-status').textContent='';
  }
  function rows() { return snapshots.flatMap(s=>s.result.fields.map(field=>({...field, snapshot:s, key:s.documentId+':'+s.result.documentKey+':'+field.id}))); }
  function render(force=false) {
    const fields=rows(), profile=selected(), values=profileValues(profile);
    const next=JSON.stringify([profile?.id,fields.map(f=>[f.key,f.label,f.required,f.automatic,f.status,f.owner,f.filledValue])]);
    if (!force && signature===next) return;
    signature=next;
    const active=document.activeElement, focusKey=active?.dataset.fillKey, selection=active?.selectionStart;
    const cards=fields.map(field=>{
      if (!drafts.has(field.key)) drafts.set(field.key,values[field.kind] || '');
      const card=document.createElement('div');card.className='form-field';
      const heading=document.createElement('div');heading.className='form-field-heading';
      const title=document.createElement('label');title.textContent=field.label+(field.required?' *':'');
      const status=document.createElement('span');status.className='field-state';
      const success=field.status==='filled' && field.owner===profile?.id && drafts.get(field.key)===field.filledValue;
      status.textContent=success?'✓':field.status==='failed'?'Check value':field.status==='existing'?'Existing':field.status==='unavailable'?'Unavailable':!field.automatic?'Manual':'Pending';
      if(success){status.classList.add('success');status.setAttribute('aria-label','Filled successfully');status.title='Filled and verified in the page';}
      heading.append(title,status);card.append(heading);
      if(field.automatic && field.status!=='existing') {
        const input=document.createElement('input');input.type=field.kind==='email'?'email':'text';input.value=drafts.get(field.key);input.dataset.fillKey=field.key;
        input.id='preview-'+field.snapshot.frameId+'-'+field.id;title.htmlFor=input.id;input.maxLength=2048;input.disabled=!profile||filling;
        input.placeholder=profile?'Enter a value or update your profile':'Choose a profile';
        input.oninput=()=>{drafts.set(field.key,input.value);signature='';if(status.classList.contains('success')){status.classList.remove('success');status.removeAttribute('aria-label');status.textContent='Pending';}updateButton();};
        card.append(input);
      } else {const detail=document.createElement('small');detail.textContent=field.message || 'Complete on the job page';card.append(detail);}
      return card;
    });
    $('form-fields').replaceChildren(...cards);
    if(focusKey){const input=[...$('form-fields').querySelectorAll('input')].find(el=>el.dataset.fillKey===focusKey);if(input){input.focus();try{input.setSelectionRange(selection,selection)}catch{}}}
    updateButton();
  }
  function updateButton(){ $('fill-fields').disabled=filling||scanning||!hasAccess()||!selected()||!rows().some(f=>f.automatic&&f.status!=='existing'&&drafts.get(f.key)?.trim()); }
  async function scan({reloadProfiles=false}={}) {
    if(!hasAccess()||!Number.isInteger(getTabId())||scanning||filling)return;
    scanning=true;updateButton();const version=generation;
    try {
      const tab=await chrome.tabs.get(getTabId());
      if(!/^https?:\/\//i.test(tab.url||''))throw new Error('Open a Greenhouse application form to see its fields.');
      if(reloadProfiles||!loaded){
        const prior=$('fill-profile').value, previous=JSON.stringify(selected());
        const found=await listProfiles();
        if(version!==generation||!hasAccess())return;
        profiles=found;loaded=true;
        const placeholder=document.createElement('option');placeholder.value='';placeholder.textContent='Choose a profile';
        $('fill-profile').replaceChildren(placeholder,...profiles.map(p=>{const option=document.createElement('option');option.value=p.id;option.textContent=p.name||p.linkedin?.fullName||p.title;return option;}));
        const saved=(await chrome.storage.session.get('fill-profile:'+getTabId()))['fill-profile:'+getTabId()];
        const choice=[prior,saved,getAttachedProfile(),profiles.length===1?profiles[0].id:''].find(id=>profiles.some(p=>p.id===id));
        $('fill-profile').value=choice||'';
        if(choice!==prior||previous!==JSON.stringify(selected())){drafts.clear();signature='';}
      }
      if(version!==generation||!hasAccess())return;
      if(currentUrl!==tab.url){currentUrl=tab.url;drafts.clear();signature='';snapshots=[];}
      // Chromium injects into accessible frames only; unrelated third-party frames are not granted access.
      await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},files:['greenhouse-form.js']});
      const results=await chrome.scripting.executeScript({target:{tabId:tab.id,allFrames:true},func:()=>globalThis.einerGreenhouse?.scan()});
      if(version!==generation||!hasAccess()||(await chrome.tabs.get(tab.id)).url!==currentUrl)return;
      // Ignore hidden application iframes, even though their own document has layout boxes.
      const key=url=>{const parsed=new URL(url);parsed.hash='';return parsed.href;};
      const reachable=new Set(results.filter(s=>s.frameId===0));
      let changed=true;
      while(changed){changed=false;for(const parent of reachable)for(const child of results){
        if(!reachable.has(child)&&child.result?.url&&(parent.result?.children||[]).some(url=>key(url)===key(child.result.url))){reachable.add(child);changed=true;}
      }}
      snapshots=[...reachable].filter(s=>s.result?.supported&&s.result.fields.length);
      const embedded=[...reachable].flatMap(s=>s.result?.frames||[]);
      permissions=[...new Set(embedded.map(url=>new URL(url).origin+'/*'))];
      const permitted=permissions.length?await chrome.permissions.contains({origins:permissions}):true;
      if(version!==generation||!hasAccess())return;
      $('enable-form').hidden=!permissions.length||permitted;
      $('form-status').textContent=rows().length ? (profiles.length?'Review values and split names before filling.':'Add a profile in the Profile tab to fill these fields.') : embedded.length&&!permitted?'Allow access to the embedded Greenhouse form.':'Open the application form on Greenhouse, then scan again.';
      render();
    } catch(error){if(version===generation){snapshots=[];render();$('form-status').textContent=error.message||'Could not read this form. Reload the page and scan again.';}}
    finally{scanning=false;updateButton();}
  }
  $('fill-profile').onchange=()=>{generation++;drafts.clear();signature='';render(true);chrome.storage.session.set({['fill-profile:'+getTabId()]:$('fill-profile').value}).catch(()=>{});};
  $('scan-fields').onclick=()=>scan({reloadProfiles:true});
  $('enable-form').onclick=async()=>{
    try {if(permissions.length&&await chrome.permissions.request({origins:permissions}))await scan();}
    catch{$('form-status').textContent='Could not access the embedded form. Open it directly on Greenhouse.';}
  };
  $('fill-fields').onclick=async()=>{
    if(filling||scanning||!hasAccess()||!selected())return;
    filling=true;const version=generation, owner=selected().id, url=currentUrl;
    updateButton();$('fill-profile').disabled=true;render(true);
    try{
      await requireAccess();
      if(version!==generation||!hasAccess())return;
      if((await chrome.tabs.get(getTabId())).url!==url)throw new Error('The page changed. Scan the new application before filling.');
      for(const snapshot of snapshots){
        if(version!==generation||!hasAccess())return;
        const fields=rows().filter(f=>f.snapshot===snapshot&&f.automatic&&f.status!=='existing').map(f=>({id:f.id,value:drafts.get(f.key)||''}));
        const [result]=await chrome.scripting.executeScript({target:{tabId:getTabId(),documentIds:[snapshot.documentId]},
          func:request=>globalThis.einerGreenhouse?.fill(request),args:[{documentKey:snapshot.result.documentKey,url:snapshot.result.url,owner,fields}]});
        if(version!==generation||!hasAccess())return;
        if(!result?.result)throw new Error('The form changed. Scan its fields again.');
        snapshot.result=result.result;
      }
      $('form-status').textContent='Filled available fields. Review the application and complete manual fields on the page.';
    }catch(error){if(version===generation)$('form-status').textContent=error.message||'Could not fill the form. Scan and retry.';}
    finally{filling=false;$('fill-profile').disabled=false;if(version===generation&&hasAccess())render(true);}
  };
  setInterval(()=>{if(hasAccess()&&!$('application').hidden)void scan();},2000);
  return {reset,refresh:()=>scan({reloadProfiles:true})};
}
