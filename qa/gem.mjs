// Offline form-less job board. No employer requests or submissions.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 const choice=(key,question)=>`<div><div><span>${question} *</span></div><div>${['Yes','No'].map(value=>
  `<div><input style="opacity:0" type=radio id="${key+value}"><label for="${key+value}">${value}</label></div>`).join('')}</div></div>`;
 const saved=process.env.EINER_GEM_LAYOUT;
 const body=saved?await readFile(saved,'utf8'):`
  <div class="jobPostingHeader-1"><a href="/">View all jobs</a></div>
  <div class="jobPostingHeader-2">Senior Full-Stack Engineer</div>
  <div class="typography-3"><h2>About Example</h2><div>Build accessible web apps for product teams. Experience with web services and continuous delivery is helpful.</div></div>
  <div class="typography-3"><h2>Compensation</h2><div>Annual base pay</div></div>
  <div class="formContainer-1"><div>Ready to apply?</div>
   ${['First name *','Last name *','Email *','LinkedIn URL','Location'].map(label=>`<div><span>${label}</span><div><input type=text></div></div>`).join('')}
   <div><span>Resume *</span><div role=presentation tabindex=0><input type=file accept=".pdf" style="display:none"><span>Click to upload or drag and drop here</span></div></div>
   ${choice('authorized','Are you legally authorized to work in the United States?')}
   ${choice('visa','Will you need sponsorship?')}
   <div><div><span>Why do you want to work with our team? *</span></div><div><textarea></textarea></div></div>
   <div><button type=submit>Apply and save</button><button type=submit>Apply without saving</button></div>
  </div>`;
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({contentType:'text/html; charset=utf-8',body}):r.abort());
 await page.goto('https://jobs.gem.com/'+(saved?'skillbench-com':'example-com')+'/opaque');
 for(const file of ['resume-controls','form-controls','job-description'])await page.addScriptTag({path:'extension/'+file+'.js'});
 const result=await page.evaluate(async()=>{
  let submitted=false;
  document.addEventListener('click',e=>{if(e.target.closest('button[type=submit]'))submitted=true;});
  const job=einerJobDescription.capture();
  const fields=einerControls.scan(true,true);
  const filled=[];
  for(const [i,value] of ['Jane','Test','test@example.test','https://example.test','Boston','Yes','No','Example answer'].entries()){
   filled.push(await einerControls.fill(true,fields[i],[value]));
  }
  const scan=einerControls.resumeScan();
  const file={name:'Test.pdf',mimeType:'application/pdf',base64:btoa('%PDF'),size:4};
  const attached=await einerControls.attachResume({...scan,id:scan.fields[0].id,file});
  return {job,submitted,fields,filled,attached,cv:scan.fields,checked:[...document.querySelectorAll('input:checked')].map(x=>x.labels[0].innerText.trim())};
 });
 assert.equal(result.job.title,'Senior Full-Stack Engineer');
 assert.equal(result.job.company,saved?'SkillBench':'Example');
 assert.match(result.job.description,/Compensation/);
 assert.doesNotMatch(result.job.description,/Ready to apply|Apply and save/);
 assert.equal(result.fields.length,8);
 assert.deepEqual(result.fields.map(f=>f.required),[true,true,true,false,false,true,true,true]);
 assert.deepEqual(result.checked,['Yes','No']);
 assert(result.filled.every(Boolean));
 assert.equal(result.cv.length,1);
 assert(result.cv[0].required&&result.cv[0].ready);
 assert.equal(result.attached.status,'selected');
 assert.equal(result.submitted,false);
 console.log('Gem posting, compensation, eight answers and PDF selection passed offline.');
}finally{await browser.close();}
