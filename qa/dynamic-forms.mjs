import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage({timezoneId:'Asia/Tokyo'});
 await page.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(/^\/[a-z-]+\.js$/.test(path))return route.fulfill({contentType:'application/javascript',body:await readFile((path==='/cities.js'?'dist':'extension')+path)});
  await route.fulfill({contentType:'text/html',body:`
   <form id="application" onsubmit="event.preventDefault();window.submitted=true">
    <label>First name<input id="first"></label>
    <label>Email<input type="email" value="keep@example.test"></label>
    <label>Area<select id="area" onchange="document.getElementById('years').hidden=false">
      <option value="">Select one</option><option>Backend</option><option>Mobile</option></select></label>
    <label>Years in Python<input id="years" type="number" min="1" hidden></label>
    <fieldset><legend>Skills</legend><label><input type="checkbox">Python</label><label><input type="checkbox">Go</label></fieldset>
    <fieldset><legend>Primary framework</legend><label><input type="radio" name="fw">Django</label><label><input type="radio" name="fw">Rails</label></fieldset>
    <label>Explain your work<textarea maxlength="80" required></textarea></label>
    <label>Cloud vendor<input role="combobox" aria-controls="list"></label>
    <ul id="list"><li role="option" onclick="window.chosen=true">AWS</li></ul>
    <label>How well do you speak?<select id="speak"><option value="">Choose</option><option>Advanced</option></select></label>
    <label>Outside contribution<input id="edit"></label>
    <label>I agree to terms<input type="checkbox" id="terms"></label>
    <label>Disability status<input id="private"></label>
    <button type="submit">Apply</button>
   </form>`});
 });
 await page.goto('https://careers.example.test/apply');
 const result=await page.evaluate(async()=>{
  const {connection}=await import('/connection.js');
  await connection({token:'mock'},'astra-session');
  window.chrome.scripting={executeScript:async({files,func,args})=>{
   if(files){for(const file of files)await import('/'+file);return [];}
   return [{result:await func(...args)}];
  }};
  const {fillRemaining}=await import('/form-assistant.js');
  const batches=[];
  const report=await fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,check:async()=>{},progress:()=>{},
   profile:{id:'demo',browserScoped:true,name:'Test Applicant',applicationAnswers:{languageSpeak:'Advanced'}},request:async(path,payload)=>{
    batches.push(payload.fields);
    document.getElementById('edit').value='Manual';
    const answers={Area:['Backend'],Skills:['Python','Go'],'Primary framework':['Django'],'Explain your work':['Built APIs'],
     'Years in Python':['3'],'Cloud vendor':['AWS'],'How well do you speak?':['$languageSpeak'],'Outside contribution':['Wrong']};
    return {aiFields:payload.fields.length,items:payload.fields.map(f=>({id:f.id,values:answers[f.label]||[]}))};
   }});
  return {batches,report,submitted:!!window.submitted,chosen:!!window.chosen};
 });
 assert.deepEqual(result.batches.map(batch=>batch.map(f=>f.label)),[['Area','Skills','Primary framework','Explain your work','Cloud vendor','How well do you speak?','Outside contribution'],['Years in Python']]);
 assert.equal(result.report.filled,8);
 assert.equal(result.submitted,false);
 assert.equal(result.chosen,true);
 assert.equal(await page.inputValue('#speak'),'Advanced');
 assert.equal(await page.inputValue('#first'),'Test');
 assert.equal(await page.inputValue('#years'),'3');
 assert.equal(await page.inputValue('#edit'),'Manual');
 assert.equal(await page.inputValue('[type=email]'),'keep@example.test');
 assert.equal(await page.inputValue('#private'),'');
 assert.equal(await page.isChecked('#terms'),false);
 assert.equal(await page.locator('input:checked').count(),3);
 console.log('Custom form, conditional controls, privacy and preservation passed.');
 // A hash-routed first step with a phone widget, detached labels and no form.
 await page.goto('https://jobs.example.test/candidate/#apply/job/123');
 await page.evaluate(()=>{document.body.innerHTML=`
  <h2>You are applying for Principal - Architecture</h2>
  <section><div><label>*Phone No:</label><div><div class="intl-tel-input">
   <div class="selected-flag" title="United States: +1"></div><input id="contact" maxlength="10" type="tel">
  </div></div></div>
  <div><label>*Email Id:</label><div><input id="mail" type="email"></div></div>
  <button onclick="window.continued=true">Continue</button></section>`;});
 const runContact=async()=>page.evaluate(async()=>{
  const {connection}=await import('/connection.js');
  await connection({token:'mock'},'astra-session');
  window.chrome.scripting={executeScript:async({files,func,args})=>{
   if(files){for(const file of files)await import('/'+file);return [];}
   return [{result:await func(...args)}];
  }};
  const {fillRemaining}=await import('/form-assistant.js');
  const batches=[];
  const result=await fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,check:async()=>{},progress:()=>{},
   profile:{id:'test',name:'Jane Test',city:'San Mateo',location:'San Francisco Bay Area',linkedinUrl:'https://www.linkedin.com/in/example',github:'https://github.com/example',browserScoped:true,phoneCountryCode:'+1',phone:'5125550100',email:'candidate@example.test'},
   request:async(path,payload)=>{
    batches.push(payload);
    return {aiFields:payload.fields.length,items:payload.fields.map(f=>({id:f.id,values:[f.type==='email'?'$email':f.type==='tel'?'$phone':'Python']}))};
   }});
  return {result,batches,continued:!!window.continued};
 });
 const local=await runContact();
 assert.equal(local.result.filled,2);
 assert.match(local.result.summary,/Profile filled 2.*No eligible fields left for AI/);
 assert.equal(local.batches.length,0);
 assert.equal(local.continued,false);
 assert.equal(await page.inputValue('#contact'),'5125550100');
 assert.equal(await page.inputValue('#mail'),'candidate@example.test');
 // A video request gets a script in the panel, never a fake URL or a completed status.
 const video=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const label='What have you built that you’re most proud of? Share a Loom or YouTube link. In the video, show it working, explain what it does, and tell us which parts you personally built.';
  const results=[];
  for(const type of ['text','url']){
   document.body.innerHTML='<form id="application"><label>'+label+'<input required type="'+type+'"></label><button>Submit application</button></form>';
   let row;
   const run=single=>fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,profile:{id:'demo'},
    single,check:async()=>{},progress:()=>{},onFields:fields=>{row=fields[0];},
    parentJob:true,job:{title:'Developer',company:'Example',description:'Build software',url:location.href},
    request:async(path,payload)=>{
     if(path!=='/applications/questions'||!payload.questions[0].label.includes('narration only'))throw Error('Missing script');
     return {answers:['I built a scheduling app.']};
    }});
   await run();
   const retry=await run(row.retry);
   results.push([row.script,row.status,retry.script,retry.confirmed,document.querySelector('input').value]);
  }
  return results;
 });
 for(const outcome of video)assert.deepEqual(outcome,['I built a scheduling app.','failed','I built a scheduling app.',false,'']);
 // Dover-style detached label, required warning, and a remount before a single-field retry.
 const dover=process.env.EINER_DOVER_FORM?await readFile(process.env.EINER_DOVER_FORM,'utf8'):`
  <form><label>Email<input type=email></label>
   <div><div>LinkedIn Profile URL *</div><div><input name=linkedinUrl type=text required></div></div>
   <button type=submit>Submit application</button>
  </form>`;
 await page.evaluate(html=>{document.body.innerHTML=html;},dover);
 const linked=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const profile={id:'test',linkedinUrl:'https://www.linkedin.com/in/example/'};
  const input=document.querySelector('[name=linkedinUrl]');
  const warning=document.createElement('p');
  warning.textContent='Required';
  input.parentElement.after(warning);
  input.setAttribute('aria-invalid','true');
  input.addEventListener('input',()=>{input.setAttribute('aria-invalid','false');warning.remove();});
  let retry;
  const sent=[];
  const run=single=>fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,profile,single,
   check:async()=>{},progress:()=>{},onFields:fields=>{retry=fields.find(f=>f.label==='LinkedIn Profile URL')?.retry||retry;},
   request:async(path,payload)=>{sent.push(...(payload.fields||payload.questions||[]).map(f=>f.label));return {items:[],aiFields:0};}});
  await run();
  const first=input.value;
  input.value='';
  const replacement=input.cloneNode();
  input.replaceWith(replacement);
  const retryResult=await run(retry);
  const second=replacement.value;
  replacement.value='https://www.linkedin.com/in/manual/';
  const occupied=await run(retry).then(()=>false,error=>error.message.includes('already has an answer'));
  return {first,second,confirmed:retryResult.confirmed,manual:replacement.value,occupied,sent};
 });
 assert.equal(linked.first,'https://www.linkedin.com/in/example/');
 assert.equal(linked.second,linked.first);
 assert.equal(linked.confirmed,true);
 assert.equal(linked.occupied,true);
 assert.equal(linked.manual,'https://www.linkedin.com/in/manual/');
 assert(!linked.sent.some(label=>label.includes('LinkedIn')));
 console.log('Detached LinkedIn Profile URL, validation, remounted retry and preserved manual entry passed.');
 await page.evaluate(()=>{document.body.innerHTML=`
  <form><label>Best way to reach you by phone<input type="tel"></label>
  <label>Inbox for updates<input type="email"></label>
  <label>Preferred programming tool<input id="tool"></label>
  <label>Reference phone<input type="tel" id="ref"></label>
  <button>Continue</button></form>`;});
 const mapped=await runContact();
 assert.equal(mapped.result.filled,3);
 assert.match(mapped.result.summary,/AI checked 3 · 3 answered · 3 applied/);
 assert.deepEqual(mapped.batches[0].fields.map(f=>f.type),['tel','email','text']);
 assert.doesNotMatch(JSON.stringify(mapped.batches),/5125550100|candidate@example.test/);
 assert.equal(await page.inputValue('#ref'),'');
 assert.equal(await page.inputValue('#tool'),'Python');
 assert.equal(await page.inputValue('[type=email]'),'candidate@example.test');
 await page.evaluate(()=>{
  document.body.innerHTML='<form id="apply"><label>Email<input type=email></label><label hidden>Phone No<input type=tel maxlength=10></label></form>';
  document.querySelector('input').onchange=()=>setTimeout(()=>document.querySelector('[hidden]').hidden=false,450);
 });
 assert.equal((await runContact()).result.filled,2);
 await page.evaluate(()=>{
  document.body.innerHTML='<form id="apply">'+Array.from({length:35},(_,i)=>'<label>Tool '+i+'<input></label>').join('')+'</form>';
 });
 const long=await runContact();
 assert.deepEqual(long.batches.map(b=>b.fields.length),[8,8,8,8,3]);
 assert.equal(long.result.filled,35);
 const outcomes=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const reports=[];
  for(const mode of ['filtered','empty','failed','retry','project']){
   document.body.innerHTML=mode==='retry'?'<form id="apply"><label>Email Id<input type="email"></label></form>':
    '<form id="apply"><label>Tools used<input type="text"></label></form>';
   if(mode==='project')document.body.innerHTML='<form id="apply"><label>Describe a project<textarea></textarea></label></form>';
   const control=document.querySelector('input');
   if(mode==='retry')control.addEventListener('input',()=>{control.value='';},{once:true});
   const result=await fillRemaining({tabId:1,documentId:'mock',url:location.href,custom:true,profile:{id:'demo',email:'jane@example.test'},
    check:async()=>{},progress:()=>{},request:async(_,payload)=>{
     if(mode==='failed')throw Error('network');
     if(mode==='retry')return {aiFields:1,items:[{id:payload.fields[0].id,values:['$email']}]};
     return {aiFields:mode==='filtered'?0:1,items:[]};
    }});
   reports.push(result.summary);
  }
  return reports;
 });
 assert.match(outcomes[0],/before AI review/);
 assert.match(outcomes[1],/AI checked 1 · 0 answered · 0 applied/);
 assert.match(outcomes[2],/request failed/);
 assert.match(outcomes[4],/No verified project answer/);
 assert.match(outcomes[3],/AI checked 1 · 1 answered · 1 applied/);
 await page.evaluate(()=>{document.body.innerHTML='<form><input type=password><input type=email><button>Continue</button></form>';});
 await assert.rejects(runContact(),/Open one application form/);
 console.log('Hash routes, detached labels, local contact references and excluded fields passed.');
 await page.goto('https://forms.example.test/r/opaque');
 await page.evaluate(()=>{document.body.innerHTML=`
  <form><h1>AI Engineer</h1>
   <span id="fullname">Full name *</span><input required aria-labelledby="fullname">
   <label>Email *<input required type=email></label>
   <label>WhatsApp number (with country code) *<input type=tel required role=combobox autocomplete=tel></label>
   <label>Country *<input required></label>
   <label>Timezone *<input required placeholder="e.g. GMT+1"></label>
   <label>LinkedIn<input type=url></label><label>GitHub<input type=url></label>
   <button type=submit>Next</button></form>`;});
 const hosted=await runContact();
 assert.equal(hosted.continued,false);
 assert.equal(hosted.batches.length,0);
 const entries=await page.evaluate(()=>window.einerControls.scan(true,true));
 assert.equal(entries.length,7);
 assert.equal(entries.filter(f=>f.required).length,5);
 assert.deepEqual(await page.locator('form input').evaluateAll(inputs=>inputs.map(el=>el.value)),[
  'Jane Test','candidate@example.test','+15125550100','United States',
  new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',timeZoneName:'shortOffset'}).formatToParts().find(p=>p.type==='timeZoneName').value,'https://www.linkedin.com/in/example','https://github.com/example'
 ]);
 await page.evaluate(()=>document.querySelector('h1').textContent='Newsletter');
 assert.equal(await page.evaluate(()=>window.einerControls.scan(true,true)),null);
 await page.evaluate(()=>{document.querySelector('h1').textContent='AI Engineer';document.body.append(document.querySelector('form').cloneNode(true));});
 assert.equal(await page.evaluate(()=>window.einerControls.scan(true,true)),null);
 console.log('Opaque application route, required fields, unrelated and ambiguous forms passed.');
 // A second step can replace all contact inputs without navigation.
 await page.evaluate(()=>{document.body.innerHTML=`<form>
  <h2>What you've built</h2>
  <h3 id="history">Your experience, in chronological order *</h3>
  <p>Role, company, dates, and what you built and owned there.</p>
  <div data-block-type="TEXTAREA"><textarea aria-labelledby="history" required></textarea></div>
  <h3 id="examples">Two things you built that you're proud of *</h3>
  <div data-block-type="TEXT">Explain what each project does and who uses it.</div>
  <div data-block-type="TEXTAREA"><textarea aria-labelledby="examples" required></textarea></div>
  <label>The best link to show us your work *<input required type=url></label>
  <h3 id="types">What kinds of things have you built? *</h3>
  <p>Tick all that apply.</p>
  <fieldset aria-labelledby="types">
   ${['Mobile apps','Websites or web apps','Data tools'].map((v,i)=>`<input id="opt${i}" style="opacity:0" type=checkbox required><label for="opt${i}">${v}</label>`).join('')}
   <div hidden><input type=checkbox id="extra"><label for="extra">Hidden option</label></div>
  </fieldset>
  <label>Your main stack *<input required type=text></label>
  <label>One thing you built that failed *<textarea required></textarea></label>
  <button type=submit>Next</button></form>`;});
 const empty=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const report=await fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,check:async()=>{},progress:()=>{},onFields:()=>{},
   profile:{id:'demo',github:'https://github.com/example',workHistory:[
    {company:'Example',title:'Engineer',startDate:'2020',description:'Data infrastructure'}]},
   request:async(path,payload)=>({aiFields:payload.fields.length,items:[]})});
  document.querySelector('form').reset();
  return report.message;
 });
 assert.match(empty,/AI checked 4 · 0 answered · 0 applied/);
 assert.match(empty,/Complete the project question/);
 const second=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const batches=[];
  const report=await fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,check:async()=>{},progress:()=>{},onFields:()=>{},
   profile:{id:'demo',github:'https://github.com/example',workHistory:[
    {company:'Second',title:'Engineer',startDate:'2022',description:'Built web apps.'},
    {company:'First',title:'Developer',startDate:'2019',description:'Built data tools.'}]},
   request:async(path,payload)=>{
    batches.push({path,fields:payload.fields});
    return {aiFields:payload.fields.length,items:payload.fields.map(f=>({id:f.id,values:f.options.length?f.options.slice(1):['Test answer']}))};
   }});
  return {batches,filled:report.filled,fields:window.einerControls.scan(true,true)};
 });
 assert.equal(second.filled,6);
 assert.equal(second.batches.length,1);
 assert.equal(second.batches[0].path,'/applications/form-answers');
 const pending=second.batches[0].fields;
 assert.equal(pending.length,4);
 assert.match(pending[0].help,/who uses it/);
 assert.deepEqual(pending[1].options,['Mobile apps','Websites or web apps','Data tools']);
 assert.equal(pending[1].help,'Tick all that apply.');
 assert.equal(await page.locator('input:checked').count(),2);
 assert.equal(await page.inputValue('input[type=url]'),'https://github.com/example');
 assert.match(await page.locator('textarea').first().inputValue(),/Developer at First.*Engineer at Second/s);
 assert.equal(second.fields.filter(f=>f.required&&f.occupied&&f.valid).length,6);
 console.log('Professional follow-up, grouped styled checkboxes, history, work link and AI context passed.');
 await page.evaluate(()=>{document.body.innerHTML='<form id="application" onsubmit="event.preventDefault();window.submitted=true">'+
  '<h1>Job Application</h1><label>Full name<input value="Keep this"></label><label>Email<input type=email value="test@example.test"></label>'+
  '<label>What method of communication should we use to contact you?<select id=method required><option value="">Select one</option><option>E-mail address</option><option>Phone call</option></select></label>'+
  '<label>Would you consider moving for this opportunity?<select id=move><option value="">Select one</option><option>Yes</option><option>No</option></select></label>'+
  '<label>How much notice would you need to give your current employer?<select id=notice><option value="">Select one</option><option>2-4 weeks</option><option>1-2 weeks</option></select></label>'+
  '<label>What level of annual earnings would you seek?<select id=salary><option value="">Select one</option><option>$90k–$119k</option><option>$120k–$150k</option></select></label>'+
  '<label>Preferred contact method<select id=ambiguous><option value="">Select</option><option>Email</option><option>E-mail</option></select></label>'+
  '<button type=submit>Submit application</button></form>';});
 const matched=await page.evaluate(async()=>{
  const {fillRemaining}=await import('/form-assistant.js');
  const calls=[];
  let latest;
  const report=await fillRemaining({custom:true,tabId:1,documentId:'mock',url:location.href,check:async()=>{},progress:()=>{},onFields:fields=>latest=fields,
   profile:{id:'demo',applicationAnswers:{compensation:'133000',contactMethod:'Email',relocation:'No'}},
   request:async(path,body)=>{
    calls.push([path,body.labels]);
    return {keys:body.labels.map(()=>path==='/applications/map-questions'?'compensation':'contactMethod')};
   }});
  return {latest,calls,report,submitted:!!window.submitted};
 });
 assert.equal(matched.calls.length,2,JSON.stringify(matched.calls));
 assert.equal(matched.report.filled,4,JSON.stringify(matched.latest));
 assert.equal(matched.latest.filter(f=>f.status==='filled').length,4);
 assert.equal(await page.inputValue('#move'),'No');
 assert.equal(await page.inputValue('#method'),'E-mail address');
 assert.equal(await page.inputValue('#notice'),'1-2 weeks');
 assert.equal(await page.inputValue('#salary'),'$120k–$150k');
 assert.equal(await page.inputValue('#ambiguous'),'');
 assert.match(matched.latest.find(f=>f.label.startsWith('Preferred')).message,/No unique option/);
 assert.equal(matched.submitted,false);
 console.log('Screening paraphrases, mapped profile keys, unique ranges, verification and ambiguity passed.');
}finally{await browser.close();}
