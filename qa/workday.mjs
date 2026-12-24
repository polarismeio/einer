// Offline end-to-end run of the Workday flow against a fixture. No account or network requests.
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {mkdir,mkdtemp,cp,readFile,writeFile,rm} from 'node:fs/promises';
import assert from 'node:assert/strict';
const temp=await mkdtemp('/tmp/einer-template-qa-'),ext=temp+'/extension';
await cp(process.cwd()+'/dist',ext,{recursive:true});
const manifest=JSON.parse(await readFile(ext+'/manifest.json','utf8'));manifest.permissions.push('downloads');manifest.optional_permissions=manifest.optional_permissions.filter(x=>x!=='downloads');manifest.host_permissions.push('https://wexinc.wd5.myworkdayjobs.com/*','https://dentsuaegis.wd3.myworkdayjobs.com/*');
// Legacy popup harness only. The shipped extension uses the side panel.
if(!process.env.EINER_WEX_UPLOAD&&!process.env.EINER_EDU_TEST&&!process.env.EINER_IMPORT_TEST&&!process.env.EINER_INFO_TEST&&!process.env.EINER_DIRECT_CREATE&&!process.env.EINER_PRIVACY_TEST&&!process.env.EINER_ENTRY_TEST&&!process.env.EINER_CHECK_TEST&&!process.env.EINER_PANEL_TEST&&!process.env.EINER_REAPPLY_TEST)manifest.action.default_popup='popup.html';
await writeFile(ext+'/manifest.json',JSON.stringify(manifest));

const pdf=Buffer.from('%PDF-1.4 fixture resume').toString('base64');
await writeFile(ext+'/backend.js',(await readFile(ext+'/backend.js','utf8')).replace('  let response;',`
 if(path==='/api/auth/login')return {email:'qa@example.test',access_token:'fixture'};
 if(config?.token==='fixture'){
  if(path==='/api/auth/session')return {email:'qa@example.test'};
  if(path==='/health'||path==='/api/auth/logout')return {ok:true};
  if(path==='/google/connections')return {configured:true,drive:{connected:true},gmail:{connected:false}};
  if(path==='/jobs/status')return {saved:false};
  if(path==='/applications/search')return {state:'ready',results:[]};
  if(path==='/drive/resume'&&${!!process.env.EINER_IMPORT_TEST})return {connected:false};
  if(path==='/drive/resume')return {connected:true,file:{id:'fixture-template'}};
  if(path==='/applications/preferences')return {};
  if(path==='/applications/workday-screening'){
   const data=JSON.parse(file);
   if(!data.description||'relocation' in data.answers||'compensation' in data.answers||'disability' in data.answers)throw Error('Incorrect screening context');
   return {keys:data.labels.map(q=>q.includes('relevant work experience')?'experienceRequirement':q.includes('educational requirement')?'educationRequirement':'manual')};
  }
  if(path==='/applications/disability-options'){
   const data=JSON.parse(file);
   if(Object.keys(data).sort().join(',')!=='options,question'||!data.question.includes('check one')||data.options[0]!=='Withhold my response')throw Error('Unexpected classification');
   return {meanings:['Decline','Yes','No']};
  }
  if(path==='/gmail/workday-link'){
   const ask=JSON.parse(file);
   if(ask.email!=='candidate@example.test'||!(ask.since>0))throw Error('Bad link request');
   // The first search is too early, as it often is with real mail.
   if(!globalThis.asked){globalThis.asked=true;return {state:'not_found'};}
   return {state:'ready',link:'https://dentsuaegis.wd3.myworkdayjobs.com/dan_global/activate/abc123/'};
  }
  if(path==='/applications/map-questions')return {keys:JSON.parse(file).labels.map(()=>'')};
  if(path==='/resume/tailor'){if(globalThis.failGeneration)throw Error('Fixture generation failed');globalThis.resumeTasks=(globalThis.resumeTasks||0)+1;const job=JSON.parse(file);if(${!!process.env.EINER_IMPORT_TEST}&&atob(job.localTemplate)!=='%PDF-profile')throw Error('Missing profile template');if(!['Dentsu','WEX'].includes(job.company)||job.description.length<100)throw Error('Bad job '+job.company+' '+job.description?.length);return {id:'task1',state:'running'};}
  if(path==='/resume/tailor/status')return {id:'task1',state:'complete'};
  if(path==='/resume/tailor/download')return {id:'file1',name:'Test Candidate.pdf',mimeType:'application/pdf',size:${Buffer.from(pdf,'base64').length},base64:'${pdf}'};
  throw Error('Unexpected fixture API '+path);
 }
 let response;`));

// The page below runs in the browser and imitates the parts of Workday that Einer touches.
function fixture(){
 const state=name=>JSON.parse(sessionStorage.getItem(name)||'null');
 const save=(name,value)=>sessionStorage.setItem(name,JSON.stringify(value));
 window.log=(entry)=>save('log',[...state('log')||[],entry]);
 const $=(s,r=document)=>r.querySelector(s);
 let serial=0;
 const field=(label,control,required)=>{const id='f'+(++serial);return `<div data-automation-id="formField-${id}"><label for="${id}">${label}${required?'<abbr title="required">*</abbr>':''}</label>${control(id)}</div>`;};
 const text=(label,required,value='')=>field(label,id=>`<input type="text" id="${id}" value="${value}">`,required);
 const area=label=>field(label,id=>`<textarea id="${id}"></textarea>`);
 const dropdown=(label,choices,required,value='Select One')=>field(label,id=>`<button type="button" aria-haspopup="listbox" id="${id}" data-choices="${choices.join('|')}">${value}</button>`,required);
 const search=(label,choices,required)=>field(label,id=>`<div data-automation-id="multiSelectContainer"><input id="${id}" data-automation-id="searchBox" data-choices="${choices.join('|')}"></div>`,required);
 const check=(label,required)=>field(label,id=>`<input type="checkbox" id="${id}">`,required);
 const date=(label,month,required)=>field(label,()=>(month?'<input data-automation-id="dateSectionMonth-input">':'')+'<input data-automation-id="dateSectionYear-input">',required);
 const radios=(label,required)=>`<fieldset data-automation-id="formField-radio"><legend>${label}${required?'*':''}</legend><label><input type="radio" name="r" value="y">Yes</label><label><input type="radio" name="r" value="n">No</label></fieldset>`;
 const footer=text=>`<button type="button" data-automation-id="pageFooterNextButton">${text}</button>`;
 const bar=name=>`<div data-automation-id="progressBar"><div data-automation-id="progressBarActiveStep">current step 2 of 6 ${name}</div></div>`;
 const block=(kind,n)=>kind==='Work Experience'
  ?`<div role="group"><h4>${kind} ${n}</h4>${text('Job Title',true)}${text('Company',true)}${text('Location')}${check('I currently work here')}${date('From',true,true)}<div class="to">${date('To',true,true)}</div>${area('Role Description')}</div>`
  :`<div role="group"><h4>${kind} ${n}</h4>${text('School or University',true)}${dropdown('Degree',["Associate's Degree","Bachelor's Degree","Master's Degree"],true)}${search('Field of Study',['Computer Science','Computer Engineering'])}${date('From',false)}${date('To (Actual or Expected)',false)}</div>`;
 const section=kind=>`<div role="group" data-section="${kind}"><h3>${kind}</h3><div class="blocks"></div><button type="button" data-automation-id="add-button">Add</button></div>`;
 const steps=[
  ['My Information',()=>search('How Did You Hear About Us?',['LinkedIn Recruiter','LinkedIn','Job Board','Website'],true)+radios('Have you previously worked for Dentsu?',true)+
   dropdown('Country',['Germany','Spain'],true,'Spain')+text('Given Name(s)',true)+text('Family Name',true)+text('Address Line 1',true)+text('Postal Code',true)+text('City',true)+
   dropdown('Phone Device Type',['Landline','Mobile'],true)+search('Country Phone Code',['Germany (+49)','Spain (+34)'],true)+text('Phone Number',true)],
  ['My Experience',()=>section('Work Experience')+section('Education')+field('Resume/CV',()=>'<input type="file" data-automation-id="file-upload-input-ref"><div class="uploaded"></div>',true)+text('LinkedIn')],
  ['Application Questions',()=>dropdown('Will you now or in the future require sponsorship for employment visa status?',['Yes','No'],true)+dropdown('Are you available to travel internationally?',['Yes','No'],true)],
  ['Voluntary Disclosures',()=>dropdown('Gender',['Female','Male','I do not wish to answer'])+check('I have read the Privacy Notice',true)+check('Yes, I have read and consent to the terms and conditions',true)],
  ['Review',()=>'<p>Check everything.</p>']
 ];
 window.languageTest=existing=>{
  window.screening=true;
  const row=(index,filled)=>'<div class="language"><h4>Language '+index+'</h4>'+
   dropdown('Language',['Spanish','English'],true,filled?'Spanish':'Select One')+
   check(existing?'Are you fluent in this language?':'I am fluent in this language.')+
   (existing?['Reading proficiency','Speaking','Writing level']:['Read','Speak','Write']).map(label=>
    dropdown(label,['Intermediate',existing?'4 - Fluent':'Fluent'],true,filled?'Intermediate':'Select One')).join('')+'</div>';
  document.body.innerHTML='<main><h2>My Experience</h2><section><h3>Languages</h3><div id="rows">'+row(1,existing)+
   '</div><button id="more">Add Another Language</button></section>'+footer('Save and Continue')+'</main>';
  $('#more').onclick=()=>$('#rows').insertAdjacentHTML('beforeend',row(2,false));
  $('[data-automation-id="pageFooterNextButton"]').onclick=()=>{
   window.saved=[...document.querySelectorAll('.language')].map(box=>
    [...box.querySelectorAll('button,input')].map(el=>el.type==='checkbox'?el.checked:el.innerText));
   document.body.innerHTML='<main><h2>Review</h2>'+footer('Submit')+'</main>';
  };
 };
 window.infoTest=()=>{
  window.screening=true;
  document.body.innerHTML='<main>'+bar('My Information')+'<h2>My Information</h2>'+
   search('How Did You Hear About Us?',['LinkedIn','LinkedIn'],true)+
   radios('Have you previously been employed by WEX Inc.? **CURRENT EMPLOYEES: Please apply via your internal Workday account instead.',true)+
   dropdown('Country',['United States of America'],true,'United States of America')+
   text('First Name',true)+text('Last Name',true)+text('City',true)+
   dropdown('State',['Alabama','California','Colorado'],true)+
   dropdown('Phone Device Type',['Landline','Mobile'],true)+
   dropdown('Country Phone Code',['United States (+1)'],true,'United States (+1)')+
   text('Phone Number',true)+footer('Save and Continue')+'</main>';
  // Workday can replace the remaining controls after a source is selected.
  document.addEventListener('click',e=>{
   if(e.target.textContent==='LinkedIn'){
    for(const box of [...document.querySelectorAll('[data-einer-field]')].slice(1)){
     const copy=box.cloneNode(true);
     copy.removeAttribute('data-einer-field');
     box.replaceWith(copy);
    }
   }
   if(e.target.textContent==='Save and Continue')window.saved=true;
  });
 };
 window.render=()=>{
  const step=state('step')||0,[name,body]=steps[step];
  document.body.innerHTML=`<main>${bar(name)}<h2>${name}</h2>${body()}${footer(name==='Review'?'Submit':'Save and Continue')}</main>`;
 };
 const signIn=()=>{document.body.innerHTML='<form><input type="email"><input type="password"><button type="button" id="signin">Sign In</button><a id="register" data-automation-id="createAccountLink" href="#">Create Account</a></form>';};
 const registerForm=()=>`<form><input type="email"><input type="password"><input type="password"><p>Review the Privacy Notice</p>
  <input id="notice" type="checkbox"><label for="notice">I have read the Privacy Notice</label><label><input id="marketing" type="checkbox">Email me job alerts</label>
  <button type="submit" data-automation-id="createAccountSubmitButton">Create Account</button><div data-automation-id="click_filter" role="button" aria-label="Create Account" style="height:20px">&nbsp;</div></form>`;
 const open=(node,choose)=>{
  document.querySelectorAll('[role=listbox]').forEach(el=>el.remove());
  const list=document.createElement('div');list.setAttribute('role','listbox');
  const duplicateSource=node.dataset.choices==='LinkedIn|LinkedIn';
  if(duplicateSource&&window.radioSource){
   list.removeAttribute('role');
   node.parentElement.append(list);
  }
  for(const [index,value] of node.dataset.choices.split('|').entries()){
   const radio=duplicateSource&&window.radioSource;
   const option=document.createElement(radio?'label':'div');
   if(!radio)option.setAttribute('role','option');
   option.textContent=value;
   if(radio)option.insertAdjacentHTML('afterbegin','<input type="radio" name="source">');
   option.onclick=event=>{
    event.preventDefault();
    if(duplicateSource)window.sourceIndex=index;
    list.remove();choose(value);
   };
   list.append(option);
  }
  if(!list.isConnected)document.body.append(list);
 };
 addEventListener('change',event=>{
  if(event.target.type!=='file'||!event.target.files.length)return;
  setTimeout(()=>{$('.uploaded').innerHTML='<div data-automation-id="file-upload-successful">Successfully Uploaded</div>';},400);
 });
 addEventListener('keydown',event=>{
  const input=event.target;
  if(event.key==='Escape')document.querySelectorAll('[role=listbox]').forEach(el=>el.remove());
  if(event.key!=='Enter'||input.dataset?.automationId!=='searchBox')return;
  if(input.closest('[data-automation-id^=formField-]').innerText.includes('How Did You Hear'))
   sessionStorage.setItem('sourceQuery',input.value);
  setTimeout(()=>open(input,value=>{const pill=document.createElement('div');pill.dataset.automationId='selectedItem';pill.textContent=value;input.parentElement.append(pill);input.value='';}),200);
 });
 addEventListener('click',event=>{
  const el=event.target;
  if(el.matches('[aria-haspopup=listbox]'))return setTimeout(()=>open(el,value=>{el.textContent=value;}),150);
  if(el.matches('[data-automation-id=add-button]')){
   const group=el.closest('[data-section]'),blocks=$('.blocks',group),kind=group.dataset.section;
   blocks.insertAdjacentHTML('beforeend',block(kind,blocks.children.length+1));return;
  }
  if(!event.isTrusted)log('untrusted '+(el.innerText||el.type||el.tagName));
  if(el.matches('[type=file]'))return;
  if(el.matches('input[type=checkbox]')&&el.closest('[role=group]')&&el.checked){el.closest('[role=group]').querySelector('.to')?.remove();return;}
  const label=el.innerText?.trim();
  if(el.matches('[data-automation-id=pageFooterNextButton]')){
   log(label);
   if(window.screening)return;
   if(label==='Submit')return setTimeout(()=>{document.body.innerHTML='<main><h2>Thank you for applying</h2></main>';},600);
   const empty=[...document.querySelectorAll('[data-automation-id^=formField-]')].filter(box=>box.querySelector('abbr')&&[...box.querySelectorAll('input[type=text]')].some(i=>!i.value));
   if(empty.length){document.body.insertAdjacentHTML('beforeend','<div data-automation-id="errorMessage">Required field</div>');return;}
   if(!state('step')){
    const seen={former:document.querySelector('input[type=radio]:checked')?.value};
    for(const box of document.querySelectorAll('[data-automation-id^=formField-]:not(fieldset)'))
     seen[box.querySelector('label').textContent.replace('*','')]=box.querySelector('[data-automation-id=selectedItem]')?.textContent??box.querySelector('[aria-haspopup]')?.textContent??box.querySelector('input').value;
    save('information',seen);
   }
   if(document.querySelector('[data-section]')){
    const seen={};
    for(const box of document.querySelectorAll('[data-automation-id^=formField-]')){
     const name=box.querySelector('label').textContent.replace('*','').replace(' (Actual or Expected)','');
     const value=box.querySelector('[type=file]')?box.querySelector('[type=file]').files[0]?.name:
      box.querySelector('[data-automation-id=selectedItem]')?.textContent??box.querySelector('[aria-haspopup]')?.textContent??
      [...box.querySelectorAll('input,textarea')].map(i=>i.type==='checkbox'?String(i.checked):i.value).join('/');
     (seen[name]||=[]).push(value);
    }
    save('experience',seen);
   }
   return setTimeout(()=>{save('step',(state('step')||0)+1);render();},300);
  }
  if(el.id==='register'){event.preventDefault();log('register link');return setTimeout(()=>{document.body.innerHTML=registerForm();},350);}
  if(el.matches('[data-automation-id=click_filter]')){
   const [a,b]=document.querySelectorAll('input[type=password]');
   if(!$('#notice').checked||$('#marketing').checked||!a.value||a.value!==b.value){log('rejected');return;}
   log('account created');save('secret',a.value);
   document.body.innerHTML='<p>A verification email has been sent. Please verify your account.</p>';return;
  }
  if(el.id==='signin'){
   const ok=state('verified')&&$('input[type=password]').value===state('secret')&&$('input[type=email]').value==='candidate@example.test';
   log(ok?'signed in':'bad sign-in');
   if(ok)setTimeout(()=>{history.pushState({},'',state('posting')+'/apply/applyManually');render();},300);
   return;
  }
  if(label==='Apply'){log(label);return setTimeout(()=>document.body.insertAdjacentHTML('beforeend','<div role="dialog"><button id="auto">Autofill with Resume</button><button id="manual" data-automation-id="applyManually">Apply Manually</button></div>'),400);}
  if(el.id==='auto'&&!window.events){log(label);save('posting',location.pathname.replace(/\/apply$/,''));return location.assign('/en-US/dan_global/login');}
  if(el.id==='email'){log(label);return setTimeout(signIn,400);}
 },true);
 if(location.pathname.includes('/activate/')){save('verified',true);log('activated');document.body.innerHTML='<p>Your account has been verified.</p>';}
 if(location.pathname.endsWith('/login'))document.body.innerHTML='<div data-automation-id="progressBar"></div><button>Sign in with Google</button><button id="email">Sign in with Email</button>';
}

// Use Chrome's native filename handling rather than Playwright's random download IDs.
await mkdir(temp+'/browser/Default',{recursive:true});
await mkdir(temp+'/downloads',{recursive:true});
await writeFile(temp+'/browser/Default/Preferences',JSON.stringify({download:{default_directory:temp+'/downloads',prompt_for_download:false}}));
const c=await chromium.launchPersistentContext(temp+'/browser',{executablePath:process.env.EINER_CHROME,channel:'chromium',headless:!process.env.EINER_HEADED,downloadsPath:temp+'/downloads',args:['--host-resolver-rules=MAP * ~NOTFOUND','--no-sandbox','--disable-extensions-except='+ext,'--load-extension='+ext]});c.setDefaultTimeout(60000);
async function run(){
 const worker=c.serviceWorkers()[0]||await c.waitForEvent('serviceworker');
 const job=await c.newPage();
 const protocol=await c.newCDPSession(job);
 await protocol.send('Browser.setDownloadBehavior',{behavior:'default'});
 const origin='https://dentsuaegis.wd3.myworkdayjobs.com';
 const url=origin+'/en-US/dan_global/job/Barcelona/Software-Developer_R1138518-1?q=software';
 const posting=JSON.stringify({'@type':'JobPosting',title:'Software Developer',hiringOrganization:{name:'Dentsu'},description:'Build and maintain web services for our clients. '.repeat(5)});
 const body=`<!doctype html><script type="application/ld+json">${posting}</script><body><h1>Software Developer</h1><button data-automation-id="jobPostingApplyButton">Apply</button></body>`;
 await job.route('**/*',r=>r.fulfill({contentType:'text/html',body:new URL(r.request().url()).pathname.includes('/job/')?body:'<!doctype html><body></body>'}));
 if(!process.env.EINER_PANEL_TEST)await job.addInitScript(`addEventListener('DOMContentLoaded',${fixture})`);
 if(process.env.EINER_ENTRY_TEST)await job.addInitScript(()=>{
  document.addEventListener('DOMContentLoaded',()=>{
   if(!location.pathname.endsWith('/login'))return;
   const observer=new MutationObserver(()=>{
    const link=document.querySelector('#register');
    if(!link)return;
    observer.disconnect();
    link.outerHTML='<button id="register" type="button">Create Account</button>';
   });
   observer.observe(document.body,{childList:true});
  });
 });
 await job.goto(url);
 const ui=await c.newPage();await ui.goto(new URL('popup.html',worker.url()).href);
 await ui.locator('#login-email').fill('qa@example.test');await ui.locator('#login-password').fill('fixture');await ui.locator('#backend-form button').click();
 await ui.waitForFunction(()=>document.querySelector('#settings-tab')&&!document.querySelector('#application-tab').hidden);
 await ui.evaluate(async infoTest=>{
  const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result);});
  await new Promise(resolve=>{
   const tx=db.transaction('profiles','readwrite');
   tx.objectStore('profiles').put({id:'qa',name:'Test Candidate',email:'candidate@example.test',city:'Berlin',addressLine:'1 Example Street',postalCode:'10115',location:'Berlin, Germany',
    phone:'+49 1512 3456789',phoneCountry:'DE',linkedinUrl:'https://www.linkedin.com/in/test-candidate',browserScoped:true,
    applicationAnswers:{disability:'No',sponsorship:'No',gender:'Man',compensation:'145000'},
    workHistory:[{company:'Example GmbH',title:'Engineer',location:'Berlin',startDate:'March 2022',endDate:'Present',description:'Builds and runs APIs for payments and reporting. '.repeat(4).trim()},
     {company:'Sample AG',title:'Developer',location:'Hamburg',startDate:'01/2019',endDate:'Feb 2022',description:'Built tools.'}],
    education:[{institution:'Example University',degree:'BSc Computer Science',fieldOfStudy:'Computer Science',gpa:'',startDate:'2015',endDate:'2018',description:''}],...(infoTest?{city:'San Diego',location:'San Diego, CA, United States',phone:'6195550100',phoneCountry:'US',phoneCountryCode:'+1'}:{})});
   tx.oncomplete=resolve;
  });
  db.close();
 },!!process.env.EINER_INFO_TEST);
 const status=()=>ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent||'');
 // Headless Chromium can drop window focus between popups.
 const openPopup=()=>worker.evaluate(async()=>{
  const [tab]=await chrome.tabs.query({url:'https://dentsuaegis.wd3.myworkdayjobs.com/*'});
  for(let i=0;;i++)try{
   await chrome.windows.update(tab.windowId,{focused:true});await chrome.tabs.update(tab.id,{active:true});
   return await chrome.action.openPopup({windowId:tab.windowId});
  }catch(error){if(i>40)throw error;await new Promise(r=>setTimeout(r,250));}
 });
 // Press Apply in a fresh popup and wait for the run to stop with a message.
 const apply=async expected=>{
  await job.bringToFront();
  await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.close());
  await job.waitForTimeout(300);
  await openPopup();
  await ui.waitForFunction(()=>{const d=chrome.extension.getViews({type:'popup'})[0]?.document;return d&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';});
  await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0].document.querySelector('#apply').click());
  let last='';
  const began=Date.now();
  for(const end=began+400000;Date.now()<end;){
   last=await status().catch(()=>last)||last;
   const busy=await worker.evaluate(async()=>Object.entries(await chrome.storage.session.get(null)).some(([k,v])=>k.startsWith('workday:')&&v.busy));
   const stored=await worker.evaluate(async()=>Object.entries(await chrome.storage.session.get(null)).find(([k])=>k.startsWith('workday:'))?.[1].status||'');
   if(!busy&&expected.test(stored)){console.log('  '+Math.round((Date.now()-began)/1000)+'s '+stored);return stored;}
   await job.waitForTimeout(400);
  }
  console.log(await job.evaluate(()=>document.body.innerText.slice(0,2000)),await job.evaluate(()=>sessionStorage.getItem('log')));
  throw Error('Expected '+expected+', last: '+last);
 };
 const log=()=>job.evaluate(()=>JSON.parse(sessionStorage.getItem('log')||'[]'));
 const value=label=>job.evaluate(text=>[...document.querySelectorAll('[data-automation-id^=formField-]')].filter(box=>box.querySelector('label,legend').textContent.replace('*','')===text)
  .map(box=>box.querySelector('[data-automation-id=selectedItem]')?.textContent??box.querySelector('[aria-haspopup]')?.textContent??[...box.querySelectorAll('input:not([type=radio]),textarea')].map(i=>i.type==='checkbox'?String(i.checked):i.value).join('/')),label);

 if(process.env.EINER_WEX_UPLOAD){
  const posting='https://wexinc.wd5.myworkdayjobs.com/en-US/WEXInc/job/US---Remote/AI-Principal-Engineer_R21940';
  const upload=posting+'/apply/autofillWithResume';
  const description=JSON.stringify({'@type':'JobPosting',title:'AI Principal Engineer',hiringOrganization:{name:'WEX'},description:'Design and deliver engineering solutions. '.repeat(5)});
  const from=posting.replace('/en-US','').replace('/US---Remote','');
  const detail=`<script type="application/ld+json">${description}</script><button data-automation-id="jobPostingApplyButton" onclick="document.querySelector('section').hidden=false">Apply</button>
   <section hidden><a target="_blank" href="${upload}">Autofill with Resume</a><button>Apply Manually</button></section>`;
  const form=`<main><h1>AI Principal Engineer</h1><div>Autofill with Resume</div>
   <div>Make completing your job application easier by uploading your resume or CV.</div>
   <div>Upload either DOC, DOCX, HTML, PDF, or TXT file types (5MB max)</div>
   <div>Drop file here or Select file<input type="file" hidden></div><div id="result"></div></main>
   <footer><button id="continue">Continue</button></footer>
   <script>
    document.querySelector('input').onchange=async e=>{
     window.pdf=await e.target.files[0].text();
     setTimeout(()=>document.querySelector('#result').innerHTML='<span>Test Candidate.pdf</span>',350);
    };
    document.querySelector('button').onclick=()=>{
     if(!window.pdf||!document.querySelector('#result').innerText)window.premature=true;
     document.body.innerHTML='<main><h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button></main>';
    };
   </script>`;
  await c.route('https://wexinc.wd5.myworkdayjobs.com/**',r=>r.fulfill({contentType:'text/html',body:r.request().url()===upload?form:detail}));
  const source=await c.newPage();
  const direct=process.env.EINER_WEX_UPLOAD==='direct';
  // Let Playwright install its offline route on the background tab before navigation.
  if(direct)await worker.evaluate(()=>{
   const create=chrome.tabs.create.bind(chrome.tabs);
   chrome.tabs.create=async options=>{
    const tab=await create({...options,url:'about:blank'});
    await new Promise(resolve=>setTimeout(resolve,400));
    return chrome.tabs.update(tab.id,{url:options.url});
   };
  });
  await source.goto(direct?upload:from);
  await source.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  const destination=direct?source:c.waitForEvent('page',{timeout:25000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  const target=await destination;
  try{
   await target.waitForFunction(()=>document.querySelector('h2')?.textContent==='Review',null,{timeout:20000});
  }catch(error){
   console.log(await worker.evaluate(async()=>Object.entries(await chrome.storage.session.get(null)).filter(([k])=>k.startsWith('workday:')).map(([k,v])=>[k,v.status])));
   throw error;
  }
  assert.equal(target.url(),upload);
  assert.equal(await target.evaluate(()=>window.premature),undefined);
  assert.equal(await target.evaluate(()=>window.pdf),'%PDF-1.4 fixture resume');
  assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
  console.log('PASS: WEX upload with hidden file input, delayed confirmation and separate footer',direct?'direct':'new tab');
  return;
 }
 if(process.env.EINER_IMPORT_TEST){
  await ui.evaluate(async()=>{
   const {readTemplate,profileTemplate}=await import('/profile-template.js');
   await profileTemplate('qa@example.test','qa',await readTemplate(new File(['%PDF-profile'],'My resume.pdf')));
  });
  const installImport=page=>page.evaluate(accountFirst=>{
   window.events=[];
   document.addEventListener('click',e=>{
    const label=e.target.textContent;
    if(!['Apply','Apply Manually','Autofill with Resume','Continue'].includes(label))return;
    window.events.push(label);
    if(label==='Apply')return;
    e.stopImmediatePropagation();
    if(label==='Autofill with Resume'){
     history.pushState({},'',location.pathname+'/apply/autofillWithResume');
     document.body.innerHTML='<main data-automation-id="applicationForm"></main>';
     setTimeout(()=>{
      document.body.innerHTML='<main><h2>Autofill with Resume</h2><input type="file"><div class="uploaded"></div><button disabled>Continue</button></main>';
      document.querySelector('input').onchange=async e=>{
       const file=e.target.files[0];
       window.events.push(file.name,await file.text());
       setTimeout(()=>document.querySelector('button').disabled=false,700);
      };
      if(!accountFirst)return;
      document.body.insertAdjacentHTML('beforeend','<div role="dialog"><h2>Create Account</h2><form><input type="email"><input type="password"></form></div>');
      setTimeout(()=>{
       const form=document.querySelector('form');
       form.insertAdjacentHTML('beforeend','<input type="password" aria-label="Verify New Password"><button type="submit">Create Account</button>');
       form.onsubmit=event=>{
        event.preventDefault();
        const [email,first,second]=form.querySelectorAll('input');
        if(email.value==='candidate@example.test'&&first.value.length>=8&&first.value===second.value)window.events.push('Account created');
        form.closest('[role=dialog]').remove();
       };
      },1200);
     },1400);
    }
    if(label==='Continue'){
     if(window.accountAfterImport){
      document.body.insertAdjacentHTML('beforeend','<div role="dialog"><button id="emailChoice">Sign in with Email</button></div>');
      document.querySelector('#emailChoice').onclick=()=>{
       document.querySelector('[role=dialog]').innerHTML='<form><input type="password"><button type="button" id="create">Create Account</button></form>';
       document.querySelector('#create').onclick=()=>{
        document.querySelector('[role=dialog]').innerHTML=`<form><h2>Create Account</h2>
         <span id="addr">Email Address*</span><input type="text" aria-labelledby="addr">
         <input type="password"><input type="password" aria-label="Verify New Password">
         <button type="submit">Create Account</button></form>`;
        document.querySelector('form').onsubmit=event=>{
         event.preventDefault();
         const [email,first,second]=event.target.querySelectorAll('input');
         if(email.value==='candidate@example.test'&&first.value.length>=8&&first.value===second.value)window.created=true;
        };
       };
      };
      return;
     }
     document.body.innerHTML='<main><h2>My Experience</h2><div data-automation-id="formField-resume"><label>Resume/CV*</label><input type="file"><span data-automation-id="file-upload-item-name">Test Candidate.pdf</span></div><button data-automation-id="pageFooterNextButton">Save and Continue</button></main>';
     document.querySelector('input').onchange=()=>window.events.push('duplicate');
     document.querySelector('button').onclick=()=>document.body.innerHTML='<main><h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button></main>';
     window.screening=true;
    }
   },true);
  },!!process.env.EINER_ACCOUNT_FIRST);
  await installImport(job);
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  if(process.env.EINER_AFTER_IMPORT)await job.evaluate(()=>window.accountAfterImport=true);
  await worker.evaluate(()=>{globalThis.failGeneration=true;});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.querySelector('#form-status')?.textContent.includes('Fixture generation failed')&&!v.document.querySelector('#apply').disabled),null,{timeout:12000,polling:100});
  assert.deepEqual(await job.evaluate(()=>window.events),[]);
  await worker.evaluate(()=>{globalThis.failGeneration=false;});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await job.waitForFunction(()=>window.events.length>0,null,{timeout:30000});
  assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
  assert.equal(await worker.evaluate(async()=>(await chrome.downloads.search({}))[0]?.state),'complete');
  assert.match((await worker.evaluate(async()=>(await chrome.downloads.search({}))[0].filename)).replaceAll('\\','/'),/\/Einer\/Test Candidate\/Dentsu-Software Developer\/Test Candidate\.pdf$/);
  if(process.env.EINER_AFTER_IMPORT){
   await job.waitForFunction(()=>window.created,null,{timeout:75000});
   assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
   assert.equal(await job.locator('input[type=file]').evaluate(el=>el.files.length),1);
   console.log('PASS: account created in a dialog over the completed resume import.');
   return;
  }
  await job.waitForFunction(()=>document.querySelector('h2')?.textContent==='Review',null,{timeout:35000});
  assert.deepEqual(await job.evaluate(()=>window.events),['Apply','Autofill with Resume',...(process.env.EINER_ACCOUNT_FIRST?['Account created']:[]),'Test Candidate.pdf','%PDF-1.4 fixture resume','Continue']);
  assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#submit-application').disabled),null,{polling:100});
  if(process.env.EINER_ACCOUNT_FIRST){
   console.log('PASS: registration first, then one upload of the prepared PDF through Review.');
   return;
  }
  await worker.evaluate(async()=>{
   globalThis.failGeneration=true;
   const keys=Object.keys(await chrome.storage.session.get(null)).filter(k=>k.startsWith('workday:'));
   await chrome.storage.session.remove(keys);
  });
  const reopened=await c.newPage();
  await reopened.route('**/*',r=>r.fulfill({contentType:'text/html',body}));
  await reopened.addInitScript(`addEventListener('DOMContentLoaded',${fixture})`);
  await reopened.goto(url+'&source=retry');
  await installImport(reopened);
  await reopened.bringToFront();
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa'&&d.querySelector('#form-status').textContent.includes('Apply prepares');
  }),null,{polling:100,timeout:15000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>
   v.document.body?.classList.contains('einer-panel')&&v.document.querySelector('#form-status').textContent.includes('already exists')
  ),null,{timeout:15000});
  assert.deepEqual(await reopened.evaluate(()=>window.events),[]);
  assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
  assert.equal((await worker.evaluate(()=>chrome.downloads.search({}))).length,1);
  console.log('PASS: existing PDF stopped Apply before navigation, generation, form entry or upload.');
  console.log('PASS: generated PDF before Apply, used Autofill with Resume, and reached Review without another upload.');
  return;
 }
 if(process.env.EINER_EDU_TEST){
  await ui.evaluate(async()=>{
   const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});
   const tx=db.transaction('profiles','readwrite'),store=tx.objectStore('profiles');
   const read=store.get('qa');
   read.onsuccess=()=>store.put({...read.result,education:[{institution:'UC Berkeley',degree:'M.S. Computer Science'}]});
   await new Promise(resolve=>tx.oncomplete=resolve);db.close();
  });
  await job.evaluate(()=>{
   window.screening=true;
   document.body.innerHTML=`<main><h2>My Experience</h2>
    <section><h3>Education 1</h3>
    <div data-automation-id="formField-school"><label>School or University*</label><input value="Example University"></div>
    <div data-automation-id="formField-degree"><label>Degree*</label><button aria-haspopup="listbox">Bachelor's Degree</button></div></section>
    <section><h3>Education 2</h3><button id="delete">Delete</button>
    <div data-automation-id="formField-school"><label>School or University*</label><input value="University of California"></div>
    <div data-automation-id="formField-degree"><label>Degree*</label><button aria-invalid="true" aria-haspopup="listbox" data-choices="Bachelor's Degree|Master's Degree|Doctorate">Select One</button>
     <span data-automation-id="errorMessage">Error: The field Degree is required and must have a value.</span></div></section>
    <button data-automation-id="pageFooterNextButton">Save and Continue</button></main>`;
   document.addEventListener('click',e=>{
    if(e.target.getAttribute('role')==='option'){
     document.querySelector('[aria-invalid]').removeAttribute('aria-invalid');
     document.querySelector('[data-automation-id=errorMessage]').remove();
    }
    if(e.target.textContent==='Save and Continue')window.saved=true;
   });
  });
  if(!process.env.EINER_DUPLICATE)await ui.evaluate(async()=>{
   const db=await new Promise(resolve=>{const r=indexedDB.open('einer',2);r.onsuccess=()=>resolve(r.result)});
   const tx=db.transaction('profiles','readwrite'),store=tx.objectStore('profiles'),read=store.get('qa');
   read.onsuccess=()=>store.put({...read.result,education:[{institution:'Example University',degree:'Bachelor'},...read.result.education]});
   await new Promise(resolve=>tx.oncomplete=resolve);db.close();
  });
  if(process.env.EINER_DUPLICATE)await job.evaluate(()=>{
   document.querySelector('input').value='University of California, Berkeley';
   const second=document.querySelectorAll('section')[1];
   const third=second.cloneNode(true);
   third.querySelector('h3').textContent='Education 3';
   third.querySelector('input').value='Incorrect parsed university';
   third.querySelector('#delete').id='thirdDelete';
   second.after(third);
   window.removed=[];
   for(const row of [second,third])row.querySelector('button').onclick=()=>{
    window.removed.push(row.querySelector('h3').textContent);
    row.remove();
   };
  });
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  if(process.env.EINER_DUPLICATE){
   await job.waitForFunction(()=>window.saved,null,{timeout:25000});
   assert.deepEqual(await job.evaluate(()=>window.removed),['Education 3','Education 2']);
   assert.deepEqual(await value('Degree'),["Bachelor's Degree"]);
   assert.deepEqual(await value('School or University'),['University of California, Berkeley']);
   console.log('PASS: kept Education 1 and removed excess rows last-first.');
   return;
  }
  await job.waitForFunction(()=>window.saved,null,{timeout:25000});
  assert.deepEqual(await value('Degree'),["Bachelor's Degree","Master's Degree"]);
  assert.deepEqual(await value('School or University'),['Example University','University of California']);
  console.log('PASS: Education 2 matched the saved UC Berkeley degree without changing Education 1.');
  return;
 }
 if(process.env.EINER_INFO_TEST){
  await job.evaluate(radio=>{window.radioSource=radio;history.replaceState({},'',location.pathname+'/apply/applyManually');window.infoTest();},!!process.env.EINER_RADIO_SOURCE);
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>/Saving My Information|My Information: fill in/.test(v.document.querySelector('#form-status')?.textContent)),null,{timeout:90000,polling:200});
  for(const [label,expected] of Object.entries({'How Did You Hear About Us?':'LinkedIn','First Name':'Test','Last Name':'Candidate',City:'San Diego',State:'California','Phone Device Type':'Mobile','Phone Number':'6195550100',Country:'United States of America','Country Phone Code':'United States (+1)'}))
   assert.deepEqual(await value(label),[expected],label);
  assert.equal(await job.locator('input[type=radio]:checked').inputValue(),'n');
  assert.equal(await job.evaluate(()=>window.sourceIndex),0,'first matching LinkedIn result');
  await job.waitForFunction(()=>window.saved===true);
  console.log('PASS: My Information survived a form rebuild and saved all ten required fields.');
  return;
 }
 if(process.env.EINER_DIRECT_CREATE){
  await job.evaluate(()=>{
   history.replaceState({},'',location.pathname+'/apply/applyManually');
   document.body.innerHTML=`<main><div>Create Account/Sign In</div>
    <h2>Create Account</h2><p>Password Requirements</p>
    <form><label for="address">Email Address*</label><input id="address" type="text">
    <label>Password*<input type="password"></label>
    <label>Verify New Password*<input type="password"></label>
    <button type="submit">Create Account</button></form>
    Already have an account? <a href="#">Sign In</a></main>`;
   document.querySelector('form').onsubmit=e=>{
    e.preventDefault();
    const [email,first,second]=e.target.querySelectorAll('input');
    window.created=email.value==='candidate@example.test'&&first.value.length>=8&&first.value===second.value;
   };
  });
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await job.waitForFunction(()=>window.created===true,null,{timeout:65000});
  console.log('PASS: direct Create Account with labeled text email and no privacy checkbox.');
  return;
 }
 if(process.env.EINER_PRIVACY_TEST){
  await job.evaluate(()=>{
   document.body.innerHTML=`<form><fieldset disabled>
    <input type="text" name="email"><input type="password"><input type="password">
    </fieldset><label><input id="notice" type="checkbox" required>Privacy Policy</label>
    <label><input id="marketing" type="checkbox">Email me job alerts</label>
    <button type="submit" disabled data-automation-id="createAccountSubmitButton">Create Account</button>
    <div data-automation-id="click_filter" role="button" aria-label="Create Account">Create Account</div></form>`;
   document.querySelector('#notice').onchange=()=>document.querySelector('fieldset').disabled=false;
   document.querySelector('[name=email]').oninput=()=>{
    for(const el of document.querySelectorAll('input[type=password]'))el.replaceWith(el.cloneNode());
   };
   document.querySelector('form').oninput=()=>{
    document.querySelector('button').disabled=![...document.querySelectorAll('fieldset input')].every(el=>el.value);
   };
  });
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&
   v.document.querySelector('#form-status').textContent.includes('Review the privacy notice')&&!v.document.querySelector('#apply').disabled),null,{timeout:12000});
  assert.equal(await job.locator('fieldset input').evaluateAll(nodes=>nodes.every(el=>!el.value)),true);
  assert.equal(await job.locator('#notice').isChecked(),false);
  await job.locator('#notice').check();
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await job.waitForFunction(()=>JSON.parse(sessionStorage.getItem('log')||'[]').includes('account created'),null,{timeout:75000});
  console.log('PASS: locked fields stayed empty, then registration resumed with a disabled submit button and replaced password controls.');
  return;
 }
 if(process.env.EINER_CHECK_TEST){
  // The posting is first covered by a Cloudflare-style check. Einer must stay
  // off it, say so, and carry on by itself once the "person" has passed it.
  await job.evaluate(()=>{
   window.postingBody=document.body.innerHTML;
   window.touched=0;
   document.title='Just a moment...';
   document.body.innerHTML='<h1>careers.example.test</h1><p>Verify you are human by completing the action below.</p><div id="challenge-form"><button id="cf">Verify</button></div>';
   for(const type of ['click','pointerdown','keydown','input'])document.addEventListener(type,()=>window.touched++,true);
  });
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&
   /verify you are human/i.test(v.document.querySelector('#form-status').textContent)),null,{timeout:20000});
  await job.waitForTimeout(5000);
  assert.equal(await job.evaluate(()=>window.touched),0,'Einer touched the check');
  assert.deepEqual((await log()),[],'Einer acted while the check was up');
  await job.evaluate(()=>{document.title='Software Developer';document.body.innerHTML=window.postingBody;});
  try{
   await job.waitForFunction(()=>JSON.parse(sessionStorage.getItem('log')||'[]').includes('Apply'),null,{timeout:60000});
  }catch(error){
   console.log('Check actions',await log());
   throw error;
  }
  console.log('PASS: Einer waited without touching the Cloudflare-style check, then pressed Apply once it cleared.');
  return;
 }
 if(process.env.EINER_ENTRY_TEST){
  await job.evaluate(()=>{
   document.body.insertAdjacentHTML('beforeend','<p>Thank you for applying to our company.</p>');
   // The Apply menu appears after navigation, with a sign-in option behind it.
   document.addEventListener('click',e=>{
    if(e.target.dataset.automationId!=='jobPostingApplyButton')return;
    history.pushState({},'',location.pathname+'/apply?source=test');
    document.body.insertAdjacentHTML('beforeend','<button>Sign in with Email</button>');
   },true);
  });
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  try{
   await job.waitForFunction(()=>JSON.parse(sessionStorage.getItem('log')||'[]').includes('account created'),null,{timeout:75000});
  }catch(error){
   console.log('Entry actions',await log());
   throw error;
  }
  assert.deepEqual((await log()).filter(x=>!x.startsWith('untrusted')).slice(0,5),['Apply','Autofill with Resume','Sign in with Email','register link','account created']);
  console.log('PASS: one side-panel Apply followed the autofill route to simulated account creation.');
  return;
 }
 if(process.env.EINER_REAPPLY_TEST){
  await job.bringToFront();
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  const runStep=async (saved,extraFirst=false)=>{
   await job.reload();
   await worker.evaluate(async()=>{
    const [tab]=await chrome.tabs.query({url:'https://dentsuaegis.wd3.myworkdayjobs.com/*'});
    await chrome.storage.session.set({['workday:'+tab.id]:{posting:tab.url.split('?')[0],profileId:'qa',busy:true,status:'Filling…',expires:Date.now()+240000}});
   });
   await job.evaluate(({saved,extraFirst})=>{
    window.screening=true;
    const resume='<div data-automation-id="formField-resume"><label>Résumé/CV*</label><input id="cv" type="file"><div class="uploaded">'+saved+'</div></div>';
    const extra='<div data-automation-id="formField-additionalAttachments"><label>Additional Attachments</label><input id="extra" type="file"></div>';
    document.body.insertAdjacentHTML('beforeend','<main><h2>My Experience</h2>'+(extraFirst?extra+resume:resume+extra)+'<button data-automation-id="pageFooterNextButton">Save and Continue</button></main>');
    document.querySelector('main').insertAdjacentHTML('beforeend','<section data-section="Work Experience"><h3>Work Experience</h3><div class="blocks"></div><button data-automation-id="add-button">Add</button></section>');
    window.addedRoles=0;
    document.addEventListener('click',e=>{if(e.target.textContent==='Add')window.addedRoles++});
    document.querySelector('#cv').addEventListener('change',()=>{
     window.historyEmptyAtUpload=!document.querySelector('.blocks').children.length;
     setTimeout(()=>{
      document.querySelector('.blocks').innerHTML=`<div role="group"><h4>Work Experience 1</h4>
       <div data-automation-id="formField-job"><label>Job Title</label><input id="title" value="Developer"></div>
       <div data-automation-id="formField-company"><label>Company*</label><input id="employer" required></div>
       <div data-automation-id="formField-workLocation"><label>Location</label><input id="place"></div>
       <div data-automation-id="formField-description"><label>Role Description</label><textarea id="role">•Built tools.   • Improved tests.   \n\n\nShipped v2.</textarea></div></div>`;
     },750);
    });
    window.uploads=[];
    document.querySelector('main').insertAdjacentHTML('afterbegin',`
     <div data-automation-id="formField-name"><label>Given Name(s)*</label><input id="given" value="Saved name"></div>
     <div data-automation-id="formField-country"><label>Country*</label><button aria-haspopup="listbox" data-choices="Germany|Spain">Spain</button></div>
     <div data-automation-id="formField-city"><label>City*</label><input id="city"></div>
     <div data-automation-id="formField-last"><label>Family Name*</label><input id="last"></div>`);
    window.fieldEdits=[];
    document.addEventListener('input',e=>window.fieldEdits.push(e.target.id));
    document.addEventListener('click',e=>{if(e.target.matches('[aria-haspopup]'))window.fieldEdits.push('country');});
    document.addEventListener('change',e=>{if(e.target.type==='file')window.uploads.push(e.target.id);});
    document.addEventListener('click',e=>{
     if(e.target.textContent!=='Save and Continue')return;
     window.roles=[...document.querySelectorAll('.blocks input,.blocks textarea')].map(el=>el.value);
     document.querySelector('main').innerHTML='<h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button>';
    });
   },{saved,extraFirst});
   await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
    const d=v.document;
    return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa'&&d.querySelector('#form-fields')?.textContent.includes('Résumé');
   }),null,{polling:100,timeout:12000});
   await job.evaluate(()=>setTimeout(()=>document.querySelector('#city').value='Restored city',240));
   await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
   await job.waitForFunction(()=>window.uploads.includes('extra')||document.querySelector('h2').innerText==='Review',null,{timeout:45000});
   assert.equal(await job.evaluate(()=>window.addedRoles),0);
   if(!saved)assert(await job.evaluate(()=>window.historyEmptyAtUpload));
   assert.deepEqual(await job.evaluate(()=>window.roles),saved?[]:['Developer','Sample AG','','• Built tools.\n• Improved tests.\n\nShipped v2.']);
   const uploads=await job.evaluate(()=>window.uploads);
   assert.deepEqual(uploads,saved?[]:['cv']);
   const edits=await job.evaluate(()=>window.fieldEdits);
   assert(edits.includes('last'));
   assert(!edits.some(id=>['country','given','city'].includes(id)),JSON.stringify(edits));
   await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#submit-application').disabled),null,{polling:100,timeout:12000});
  };
  await runStep('<div data-automation-id="file-upload-item-name">Test Candidate.pdf</div>');
  await runStep('',true);
  await runStep('<a href="#file">Test Candidate.pdf</a>',true);
  assert.equal(await worker.evaluate(()=>globalThis.resumeTasks),1);
  const blocked=await worker.evaluate(async()=>{
   const [tab]=await chrome.tabs.query({url:'https://dentsuaegis.wd3.myworkdayjobs.com/*'});
   const [result]=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
    const api=globalThis.einerWorkdayForm;
    const main=document.querySelector('main');
    const field=label=>'<div data-automation-id="formField-file"><label>'+label+'</label><input type="file"></div>';
    const cv=field('Resume/CV');
    const checks=[];
    for(const other of ['Additional Attachments','Cover Letter','Upload a file','Portfolio']){
     main.innerHTML=field(other);
     checks.push(!api.scan().resumeId);
    }
    main.innerHTML=cv+field('CV');
    checks.push(!api.scan().resumeId);
    for(const change of ['saved','replaced','renamed','uploading']){
     main.innerHTML=cv;
     const id=api.scan().resumeId;
     const box=main.firstElementChild;
     if(change==='saved')box.insertAdjacentHTML('beforeend','<div>Existing.pdf</div>');
     if(change==='replaced')box.querySelector('input').outerHTML='<input type="file">';
     if(change==='renamed')box.querySelector('label').textContent='Additional Attachments';
     if(change==='uploading')box.setAttribute('aria-busy','true');
     checks.push(!!id&&!await api.attach(id,{base64:'',name:'Test.pdf',mimeType:'application/pdf'})&&!box.querySelector('input').files.length);
    }
    return checks;
   }});
   return result.result;
  });
  assert.deepEqual(blocked,Array(9).fill(true));
  console.log('PASS: refreshed Workday preserves saved files and uploads once to the empty CV field only.');
  return;
 }
 if(process.env.EINER_LANGUAGE_TEST){
  const existing=!!process.env.EINER_EXISTING_LANGUAGE;
  await job.evaluate(existing=>window.languageTest(existing),existing);
  const result=await apply(/Ready. Review your application|My Experience: fill in/);
  assert.match(result,/Ready/);
  const level=existing?'4 - Fluent':'Fluent';
  const expected=[['English',true,level,level,level]];
  if(existing)expected.unshift(['Spanish',false,'Intermediate','Intermediate','Intermediate']);
  assert.deepEqual(await job.evaluate(()=>window.saved),expected);
  console.log('PASS: language selections through Review',existing?'with imported language and alternate wording':'on an empty row');
  return;
 }
 if(process.env.EINER_SELF_IDENTIFY_TEST){
  await job.evaluate(ai=>{
   window.screening=true;
   document.body.innerHTML=`<main><h2>Self Identify</h2>
    <h3>Voluntary Self-Identification of Disability</h3><p>Expires 07/31/2029</p>
    <div data-automation-id="formField-name"><label>Name*</label><input required></div>
    <div data-automation-id="formField-employee"><label>Employee ID (if applicable)</label><input></div>
    <div data-automation-id="formField-date"><label>Date*</label>
     <input data-automation-id="dateSectionMonth-input" placeholder="MM" required>
     <input data-automation-id="dateSectionDay-input" placeholder="DD" required>
     <input data-automation-id="dateSectionYear-input" placeholder="YYYY" required>
    </div>
    <fieldset data-automation-id="formField-disability"><legend>Please check one of the boxes below:*</legend>
     ${(ai?['Withhold my response','I presently have a disability or did previously','I have never had a disability']:
      ['Yes, I have a disability, or have had one in the past','No, I do not have a disability and have not had one in the past','I do not want to answer'])
      .map(option=>'<label><input type="checkbox">'+option+'</label>').join('')}
    </fieldset><label><input type="checkbox">Subscribe to updates</label>
    <button data-automation-id="pageFooterNextButton">Save and Continue</button></main>`;
   window.addEventListener('click',event=>{
    if(event.target.textContent!=='Save and Continue')return;
    event.stopImmediatePropagation();
    window.saved=[...document.querySelectorAll('main input')].map(el=>el.type==='checkbox'?el.checked:el.value);
    document.querySelector('main').innerHTML='<h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button>';
   },true);
  },!!process.env.EINER_AI_CHOICES);
  const result=await apply(/Ready. Review your application|Self Identify: fill in/);
  assert.match(result,/Ready/);
  const today=await job.evaluate(()=>new Date().toLocaleDateString('en-US',{month:'2-digit',day:'2-digit',year:'numeric'}));
  assert.deepEqual(await job.evaluate(()=>window.saved),['Test Candidate','',...today.split('/'),false,!process.env.EINER_AI_CHOICES,!!process.env.EINER_AI_CHOICES,false]);
  const steps=await worker.evaluate(async()=>Object.entries(await chrome.storage.session.get(null)).find(([key])=>key.startsWith('workday:'))[1].steps);
  assert.equal(steps[0].questions.filter(q=>q.label==='Disability status'&&q.complete).length,1);
  console.log('PASS: Self Identify uses full name and local date, leaves employee ID empty and stops at Review.');
  return;
 }
 if(process.env.EINER_EMPLOYER_TEST){
  await job.evaluate(()=>{
   window.screening=true;
   document.body.innerHTML='<main><h2>Application Questions</h2><button data-automation-id="pageFooterNextButton">Save and Continue</button></main>';
   const form=document.querySelector('main');
   const questions=[
    'Are you currently, or have you previously been employed by The Home Depot, or any of our subsidiaries? For a complete listing of subsidiaries, please click here. This does not apply if you are an active contractor, former contractor, or Military Fellow.',
    'Do you have any relatives currently working for The Home Depot, or any of our subsidiaries?',
    'Preferred Contact Method',
    'Desired Total Annual Compensation',
    'Are you currently eligible to work in the United States and authorized to work for The Home Depot?',
    'Will you now or in the future require sponsorship by the Home Depot to attain or maintain your employment eligibility?',
    'Are you willing to relocate?',
    'Are you currently 18 years of age or older?',
    'Are you willing to take a drug test if the position requires?',
    'Based on the job description, do you have the required amount of directly relevant work experience?',
    'Do you meet the educational requirement as specified in the job description?',
    'Never miss a new career opportunity! Sign up to receive SMS text notifications of next steps and appointments delivered straight to your device. Frequency Varies. Message and data rates may apply. For more information text HELP. To opt-out text STOP.'
   ];
   questions.forEach((label,i)=>{
    const box=document.createElement('div');
    box.dataset.automationId='formField-'+i;
    box.innerHTML='<label>'+label+'*</label>'+(i===3?'<input type="text">':'<button aria-haspopup="listbox">Select One</button>');
    if(i!==3)box.querySelector('button').dataset.choices=i===2?'Phone|E-mail':'No|Yes';
    form.insertBefore(box,form.lastChild);
   });
   window.addEventListener('click',event=>{
    if(event.target.textContent!=='Save and Continue')return;
    event.stopImmediatePropagation();
    window.saved=[...form.querySelectorAll('input,button[aria-haspopup]')].map(el=>el.innerText||el.value);
    form.innerHTML='<h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button>';
   },true);
  });
  const result=await apply(/Ready. Review your application|Application Questions: fill in/);
  assert.match(result,/relatives/);
  assert.equal(await job.evaluate(()=>window.saved),undefined);
  const values=await job.evaluate(()=>[...document.querySelectorAll('main input,main button[aria-haspopup]')].map(el=>el.innerText||el.value));
  assert.deepEqual(values,['No','Select One','E-mail','145000','Yes','No','No','Yes','Yes','Yes','Yes','Yes']);
  await job.evaluate(()=>document.querySelectorAll('main button[aria-haspopup]')[1].textContent='No');
  assert.match(await apply(/Ready. Review your application/),/Ready/);
  assert.deepEqual(await job.evaluate(()=>window.saved),values.map((value,i)=>i===1?'No':value));
  console.log('PASS: employer screening pauses only for relatives and resumes to Review with mocked requirement decisions.');
  return;
 }
 if(process.env.EINER_SCREENING_TEST){
  await job.evaluate(()=>{
   window.screening=true;
   document.body.innerHTML='<main><h2>Application Questions</h2><button data-automation-id="pageFooterNextButton">Save and Continue</button></main>';
   const form=document.querySelector('main');
   const fields=[
    ['ZIP / Postal Code',null],
    ['Are you 18 years of age or older?',['No','Yes']],
    ['Do you have a high school diploma or GED?',['No','Yes']],
    ['Are you legally authorized to work in the United States?',['No','Yes']],
    ['Are you legally authorized to work in the country you are applying for?',['No','Yes']],
    ['Would you require visa sponsorship from dentsu to continue working for us?',['Yes','No']],
    ['What is your desired salary (in the currency of the country you are applying for)?',null],
    ['What is your availability to start?',['Available Immediately','1-2 weeks','2-4 weeks','4-6 weeks','6-8 weeks']],
    ['Currency',['EUR','CAD','USD - US Dollar']],
    ['Desired salary',['$80,000 - $119,999','$120,000 - $150,000','$150,001 - $190,000']]
   ];
   fields.forEach(([label,choices],index)=>{
    const box=document.createElement('div');
    box.dataset.automationId='formField-'+index;
    box.innerHTML='<label>'+label+'*</label>'+(choices?'<button aria-haspopup="listbox">Select One</button>':'<input type="text">');
    if(choices)box.querySelector('button').dataset.choices=choices.join('|');
    form.insertBefore(box,form.lastChild);
   });
   window.addEventListener('click',event=>{
    if(event.target.textContent!=='Save and Continue')return;
    event.stopImmediatePropagation();
    window.saved=[...form.querySelectorAll('input,button[aria-haspopup]')].map(el=>el.innerText||el.value);
    form.innerHTML='<h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button>';
   },true);
  });
  const result=await apply(/Ready. Review your application|Application Questions: fill in/);
  assert.match(result,/USD amount without conversion/);
  assert.deepEqual(await job.evaluate(()=>window.saved),['10115','Yes','Yes','Yes','Yes','No','145000','1-2 weeks','USD - US Dollar','$120,000 - $150,000']);
  const steps=await worker.evaluate(async()=>Object.entries(await chrome.storage.session.get(null)).find(([key])=>key.startsWith('workday:'))[1].steps);
  assert.equal(steps.length,1);
  assert.equal(steps[0].questions.length,10);
  assert(steps[0].questions.every(q=>q.complete&&Object.keys(q).sort().join(',')==='complete,label'));
  assert(!JSON.stringify(steps).includes('145000'));
  console.log('PASS: authorization, sponsorship, salary, availability and salary ranges through Review.');
  return;
 }
 if(process.env.EINER_PANEL_TEST){
  await job.route('**/apply/applyManually',r=>r.fulfill({contentType:'text/html',body:'<main><h2>Review</h2><button data-automation-id="pageFooterNextButton">Submit</button></main>'}));
  await job.evaluate(()=>{
   document.body.innerHTML='<main><h2>My Information</h2><div data-automation-id="formField-city"><label for="city">City*</label><input id="city" type="text" required></div><div data-automation-id="formField-optional"><label>Optional question</label><input type="text"></div><button data-automation-id="pageFooterNextButton">Save and Continue</button></main>';
   window.addEventListener('click',event=>{
    if(event.target.textContent!=='Save and Continue')return;
    event.stopImmediatePropagation();
    sessionStorage.setItem('city',document.querySelector('#city').value);
    location.assign(location.pathname+'/apply/applyManually');
   },true);
  });
  await job.bringToFront();
  assert.equal(await worker.evaluate(()=>chrome.action.getPopup({})),'');
  assert.equal(await worker.evaluate(async()=>(await chrome.sidePanel.getPanelBehavior()).openPanelOnActionClick),true);
  await ui.evaluate(async()=>chrome.sidePanel.open({windowId:(await chrome.windows.getCurrent()).id}));
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>{
   const d=v.document;
   return d.body?.classList.contains('einer-panel')&&!d.querySelector('#apply').disabled&&d.querySelector('#fill-profile').value==='qa';
  }),null,{polling:100,timeout:12000});
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#application-tab').click());
  const expectCity=async checked=>ui.waitForFunction(done=>{
   const d=chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel'))?.document;
   return d&&!d.querySelector('#workday-password')&&d.querySelectorAll('#form-fields .form-field').length===1&&
    d.querySelector('#form-fields .form-field-name')?.textContent==='City *'&&
    !!d.querySelector('#form-fields .field-state.success')===done;
  },checked,{polling:100,timeout:10000});
  await expectCity(false);
  await ui.waitForFunction(()=>!!chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('.answer-one:enabled'));
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('.answer-one').click());
  await expectCity(true);
  assert.equal(await job.locator('#city').inputValue(),'Berlin');
  assert.equal(await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('.question-answer')?.textContent),'Berlin');
  await job.locator('#city').evaluate(el=>el.setAttribute('aria-invalid','true'));
  await expectCity(false);
  await job.locator('#city').fill('');
  await job.locator('#city').evaluate(el=>el.removeAttribute('aria-invalid'));
  await expectCity(false);
  await ui.evaluate(()=>chrome.extension.getViews().find(v=>v.document.body?.classList.contains('einer-panel')).document.querySelector('#apply').click());
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&v.document.querySelector('#form-status').textContent.includes('My Information')),null,{polling:100,timeout:15000});
  const panel=()=>worker.evaluate(async()=>(await chrome.runtime.getContexts({contextTypes:['SIDE_PANEL']}))[0]?.documentId);
  const initial=await panel();
  assert(initial);
  await job.waitForURL('**/apply/applyManually',{timeout:30000});
  assert.equal(await job.evaluate(()=>sessionStorage.getItem('city')),'Berlin');
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&v.document.querySelector('#form-status')?.textContent.includes('Ready. Review')&&!v.document.querySelector('#submit-application').hidden),null,{timeout:10000,polling:200});
  await expectCity(true);
  assert.equal(await panel(),initial);
  assert.equal(await ui.evaluate(()=>chrome.extension.getViews({type:'popup'}).length),0);
  const other=await c.newPage();
  await other.bringToFront();
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&v.document.querySelector('#submit-application').disabled),null,{polling:150,timeout:8000});
  await job.bringToFront();
  await ui.waitForFunction(()=>chrome.extension.getViews().some(v=>v.document.body?.classList.contains('einer-panel')&&!v.document.querySelector('#submit-application').disabled),null,{polling:150,timeout:8000});
  await expectCity(true);
  assert.equal(await panel(),initial);
  console.log('PASS: Workday side panel stayed through Save and Continue to Review.');
  return;
 }
 // One press: create the account, verify it, sign in, answer the source and continue.
 await apply(/Application Questions: fill in Are you available to travel internationally/);
 assert.deepEqual((await log()).filter(x=>!x.startsWith('untrusted')).slice(0,10),['Apply','Autofill with Resume','Sign in with Email','register link','account created','activated','Apply','Autofill with Resume','Sign in with Email','signed in']);
 assert(await job.evaluate(()=>{const s=JSON.parse(sessionStorage.getItem('secret'));return s.length===20&&[/[a-z]/,/[A-Z]/,/[0-9]/,/[^a-z0-9]/i].every(re=>re.test(s));}));
 const info=JSON.parse(await job.evaluate(()=>sessionStorage.getItem('information')));
 assert.equal(await job.evaluate(()=>sessionStorage.getItem('sourceQuery')),'LinkedIn');
 assert.equal(info['How Did You Hear About Us?'],'LinkedIn');
 assert.deepEqual([info['Given Name(s)'],info['Family Name'],info['Country'],info['City']],['Test','Candidate','Germany','Berlin']);
 assert.deepEqual([info['Address Line 1'],info['Postal Code'],info['Phone Device Type'],info['Country Phone Code'],info['Phone Number']],['1 Example Street','10115','Mobile','Germany (+49)','15123456789']);
 assert.equal(info.former,'n');
 assert.deepEqual(await value('Will you now or in the future require sponsorship for employment visa status?'),['No']);
 assert.deepEqual(await value('Are you available to travel internationally?'),['Select One']);
 await job.evaluate(()=>{document.querySelectorAll('[aria-haspopup]')[1].textContent='Yes';});
 // Both required agreements are accepted, so this press runs through to Review.
 const submitHidden=()=>ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#submit-application')?.hidden);
 if(!await ui.evaluate(()=>chrome.extension.getViews({type:'popup'}).length)){await job.bringToFront();await openPopup();}
 await ui.waitForFunction(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent.includes('fill in'));
 assert.equal(await submitHidden(),true,'Submit is offered only at Review');
 // Repeat Apply must stop on an existing download. Clear only this isolated
 // browser's fixture record to exercise later steps as a separate scenario.
 const clearTestDownload = () => worker.evaluate(async()=>{
  for(const item of await chrome.downloads.search({state:'complete'})){
   if(item.filename.endsWith('Test Candidate.pdf'))await chrome.downloads.erase({id:item.id});
  }
 });
 const beforeRetry=await log();
 await apply(/Résumé already exists/);
 assert.deepEqual(await log(),beforeRetry);
 await clearTestDownload();
 await apply(/Ready. Review your application/);
 // Every click in the run was real browser input, not a script call.
 assert.deepEqual((await log()).filter(x=>x.startsWith('untrusted')),[]);
 assert.equal((await log()).filter(x=>x==='Submit').length,0);
 assert.equal((await log()).filter(x=>x==='account created').length,1);
 // Wait on the popup, reopening it if headless Chromium closed it.
 const popupUntil=async(read)=>{
  for(const end=Date.now()+60000;Date.now()<end;){
   if(!await ui.evaluate(()=>chrome.extension.getViews({type:'popup'}).length)){await job.bringToFront();await openPopup();}
   else if(await ui.evaluate(read))return;
   await job.waitForTimeout(500);
  }
  throw Error('Popup state: '+JSON.stringify(await ui.evaluate(()=>{const d=chrome.extension.getViews({type:'popup'})[0]?.document;return d&&{hidden:d.querySelector('#submit-application').hidden,disabled:d.querySelector('#submit-application').disabled,status:d.querySelector('#form-status').textContent};})));
 };
 // Einer now offers Submit, and only that press sends the application.
 await popupUntil(()=>{const b=chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#submit-application');return !!b&&!b.hidden&&!b.disabled;});
 assert.equal((await log()).filter(x=>x==='Submit').length,0);
 await ui.evaluate(()=>chrome.extension.getViews({type:'popup'})[0].document.querySelector('#submit-application').click());
 await popupUntil(()=>chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#form-status')?.textContent==='Application submitted.');
 assert.equal(await submitHidden(),true);
 assert.equal((await log()).filter(x=>x==='Submit').length,1);
 assert.deepEqual((await log()).filter(x=>x.startsWith('untrusted')),[]);
 if(!await ui.evaluate(()=>chrome.extension.getViews({type:'popup'}).length)){await job.bringToFront();await openPopup();}
 assert.equal(await ui.evaluate(()=>!!chrome.extension.getViews({type:'popup'})[0]?.document.querySelector('#workday-password')),false);

 await clearTestDownload();
 // Check what My Experience was given by rendering it again and running that step alone.
 await job.evaluate(()=>{sessionStorage.setItem('step','1');window.render();});
 await apply(/Application Questions: fill in/);
 const sent=await job.evaluate(()=>sessionStorage.getItem('experience'));
 const experience=JSON.parse(sent);
 for(const key of ['Job Title','Role Description','Company','I currently work here'])assert.equal(experience[key],undefined);
 assert.deepEqual(experience['From'],['2015']);
 assert.deepEqual(experience['To'],['2018']);
 assert.deepEqual(experience['Degree'],["Bachelor's Degree"]);
 assert.deepEqual(experience['Field of Study'],['Computer Science']);
 assert.deepEqual(experience['School or University'],['Example University']);
 assert.deepEqual(experience['LinkedIn'],['https://www.linkedin.com/in/test-candidate']);
 assert.deepEqual(experience['Resume/CV'],['Test Candidate.pdf']);
 console.log('PASS: Workday run creates the account, accepts the required agreements, fills each step, attaches the resume and submits only when Submit is pressed in Einer.');
}
try{await run();}finally{await c.close();await rm(temp,{recursive:true,force:true});}
