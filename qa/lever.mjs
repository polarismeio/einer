// Offline regression for an application with job details on the public parent URL.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolveField} from '../extension/form-assistant.js';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 const url='https://jobs.lever.co/example/11111111-2222-3333-4444-555555555555';
 const description='Build and maintain a distributed database platform. Work with our engineers to improve reliability, monitoring and automation.';
 const posting={'@type':'JobPosting',title:'Platform Engineer',hiringOrganization:{name:'Example'},description};
 const form=`<div class="posting-header"><h2>Platform Engineer</h2></div>
 <form id="application-form">
 <label><div class="application-label">Resume/CV ✱</div><input name="resume" type="file"><span>Analyzing resume...</span></label>
 <label><div class="application-label">Full name✱</div><input name="name" required></label>
 <label><div class="application-label">Email✱</div><input type="email" name="email" required></label>
 <label><div class="application-label">Current location</div><div class="application-field">
 <input name="location" class="location-input"><input type="hidden" name="selectedLocation">
 <div class="dropdown-results"></div><span>No location found. Try entering a different location</span><span>Loading</span></div></label>
 </form>`;
 await page.route('**/*',r=>{
  if(r.request().url()===url)return r.fulfill({contentType:'text/html; charset=utf-8',body:`<script type="application/ld+json">${JSON.stringify(posting)}</script>`});
  if(r.request().url().startsWith(url+'/apply'))return r.fulfill({contentType:'text/html; charset=utf-8',body:form});
  return r.abort();
 });
 await page.goto(url+'/apply?source=test');
 for(const file of ['resume-controls','form-controls','job-description'])await page.addScriptTag({content:await readFile('extension/'+file+'.js','utf8')});
 await page.evaluate(()=>{
  const input=document.querySelector('.location-input'),results=document.querySelector('.dropdown-results');
  input.value='Hanoi Capital Region';
  document.querySelector('[name=selectedLocation]').value=JSON.stringify({name:input.value,country:"Vietnam"});
  input.onkeydown=()=>{
   window.lookup=input.value;
   setTimeout(()=>{results.innerHTML='<div class="dropdown-location">Capital Region, DNK</div><div class="dropdown-location">Hanoi, CAN</div><div class="dropdown-location">Hà Nội, Hanoi, VNM</div>';},50);
  };
  results.onmousedown=e=>{
   input.value=e.target.textContent;
   document.querySelector('[name=selectedLocation]').value=JSON.stringify({name:input.value});
   results.replaceChildren();
  };
  input.onblur=()=>{if(!document.querySelector('[name=selectedLocation]').value)input.value='';};
 });
 const job=await page.evaluate(()=>einerJobDescription.loadApplication());
 assert.equal(job.description,description);
 assert.equal(job.company,'Example');
 const fields=await page.evaluate(()=>einerControls.scan(true,true));
 assert.deepEqual(fields.map(f=>f.label),['Full name','Email','Current location']);
 const profile={name:'Jane Example',email:'jane@example.test',location:'Hanoi, Vietnam'};
 for(const f of fields){
  const values=resolveField(f,profile,true);
  assert.ok(Array.isArray(values),f.label);
  assert.equal(await page.evaluate(([field,answer])=>einerControls.fill(true,field,answer,true,{city:'Hanoi',country:'Vietnam',codes:['VN','VNM']}),[f,values]),true);
 }
 assert.equal(await page.inputValue('[name=name]'),profile.name);
 assert.equal(await page.evaluate(()=>window.lookup),'Hanoi');
 assert.equal(await page.inputValue('[name=location]'),'Hà Nội, Hanoi, VNM');
 assert.equal(JSON.parse(await page.inputValue('[name=selectedLocation]')).name,'Hà Nội, Hanoi, VNM');
 const location=()=>page.evaluate(()=>einerControls.scan(true,true).find(f=>f.label==='Current location'));
 assert.ok((await location()).matches);
 await page.evaluate(()=>document.querySelector('[name=selectedLocation]').value='');
 assert.equal(!!(await location()).occupied,false);
 await page.evaluate(()=>{
  const input=document.querySelector('.location-input');
  input.value='Hanoi Capital Region';
  input.onkeydown=()=>document.querySelector('.dropdown-results').innerHTML='<div class="dropdown-location">Capital Region, DNK</div>';
  input.onblur=()=>{input.value='';document.querySelector('.dropdown-results').replaceChildren();};
 });
 assert.equal(await page.evaluate(field=>einerControls.fill(true,field,['Hanoi Capital Region'],true,{codes:['VNM']}),await location()),false);
 assert.equal(await page.inputValue('[name=location]'),'Hanoi Capital Region');
 assert.equal(await page.inputValue('[name=selectedLocation]'),'');
 const [resume]=await page.evaluate(()=>einerControls.resumeScan().fields);
 assert.ok(resume.ready&&resume.required);
 assert.doesNotMatch(resume.label,/Analyzing/);
 for(const mode of ['success','failure','removed']){
  const result=await page.evaluate(async mode=>{
   const input=document.querySelector('[name=resume]');
   input.value='';
   input.id='resume-upload-input';
   input.closest('label').innerHTML='<div class="application-field"><a><span class="filename"></span></a>'+
    '<span hidden class="resume-upload-working">Reading</span><span hidden class="resume-upload-success">Success</span>'+
    '<span hidden class="resume-upload-failure">Unreadable</span></div>';
   const box=document.querySelector('label .application-field'),link=box.querySelector('a');
   link.append(input);
   let changes=0;
   input.onchange=()=>{
    changes++;
    link.className='has-file';
    link.querySelector('.filename').textContent=input.files[0].name;
    box.querySelector('.resume-upload-working').hidden=false;
    setTimeout(()=>{
     box.querySelector('.resume-upload-working').hidden=true;
     if(mode==='removed')input.value='';
     else box.querySelector('.resume-upload-'+mode).hidden=false;
    },800);
   };
   const {url,documentKey,fields}=einerControls.resumeScan();
   const file={name:'Test.pdf',mimeType:'application/pdf',base64:btoa('%PDF-test'),size:9};
   const attach=()=>einerControls.attachResume({url,documentKey,id:fields[0].id,file}).then(r=>r.status,e=>e.message);
   const first=attach();
   const during=einerControls.resumeScan().fields[0];
   const status=await first;
   const retry=mode==='removed'?'':await attach();
   return {status,changes,retry,during};
  },mode);
  assert.equal(result.during.ready,false);
  assert.equal(result.changes,1);
  if(mode==='removed')assert.match(result.status,/did not retain/);
  else{
   assert.equal(result.status,mode==='success'?'parsed':'unparsed');
   assert.match(result.retry,/field changed/);
  }
 }
 await page.locator('h2').evaluate(el=>el.textContent='Another role');
 await assert.rejects(page.evaluate(()=>einerJobDescription.loadApplication()));
 console.log('Lever posting, title mismatch, profile fields, location selection and résumé attachment, parser failure, removal and duplicate protection passed.');
}finally{await browser.close();}
