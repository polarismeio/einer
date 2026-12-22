const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const p=await browser.newPage();let html='';
 await p.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
 async function load(body){html=body;await p.goto('https://job-boards.greenhouse.io/ritual/jobs/1');await p.addScriptTag({content:await readFile('extension/job-description.js','utf8')});}
 const description='<h2>Responsibilities</h2><p>Build reliable Python and FastAPI services with MongoDB and AWS. Collaborate with engineering teams to deploy and maintain production systems.</p><h2>Benefits</h2><p>Flexible work and learning budget.</p>';
 await load('<title>Job Application for Backend Engineer at Ritual</title><h1>Backend Engineer</h1><div class="job__description">'+description+'<form><label>PRIVATE FORM TEXT<input value="PRIVATE VALUE"></label></form></div><footer>PRIVATE FOOTER</footer>');
 let data=await p.evaluate(()=>einerJobDescription.capture());
 assert.equal(data.company,'Ritual');assert.match(data.description,/Flexible work/);assert.match(data.description,/MongoDB/);assert(!data.description.includes('PRIVATE'));
 // Structured HTML metadata is parsed inertly and includes the end of the description.
 await load('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'Backend Engineer',hiringOrganization:{name:'Ritual'},description})+'</script>');
 data=await p.evaluate(()=>einerJobDescription.capture());assert.equal(data.source,'JobPosting.description');assert.match(data.description,/learning budget/);
 const preview='Build software and maintain distributed systems. '.repeat(4).trim();
 await load('<div class="job__description">'+preview+'…</div><script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'Backend Engineer',hiringOrganization:{name:'Ritual'},description:preview+' Required experience at the end.'})+'</script>');
 assert.deepEqual(await p.evaluate(()=>einerJobDescription.metadata()),{title:'Backend Engineer',company:'Ritual'});
 assert.match(await p.evaluate(()=>einerJobDescription.capture().description),/Required experience at the end/);
 await load('<h1>Careers</h1><script type="application/ld+json">'+JSON.stringify([{'@type':'JobPosting',title:'One',description},{'@type':'JobPosting',title:'Two',description}])+'</script>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/one specific job/);
 await load('<title>Job Application for Engineer at Ritual</title><h1>Engineer</h1><div class="job__description">'+'x'.repeat(150001)+'</div>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/too large/);
 await load('<h1>Missing description</h1><form><textarea>Do not upload this</textarea></form>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/complete job description/);
 // Signed-in applications can render the job and the account form side by side.
 const column=`<div><p>Build useful tools for candidates. Work with product designers on browser extensions.</p>
 <h3><strong>What You’ll Do</strong></h3><ul><li>Develop accessible web apps and maintain APIs.</li></ul>
 <h3>What We're Looking For</h3><p>Experience with testing and deployment.</p>
 <div style="display:none">PRIVATE HIDDEN TEXT</div><h3>Benefits</h3><p>Flexible schedule.</p></div>`;
 const account='<aside><p>Applying as PRIVATE</p><form><label>Full name<input value="PRIVATE"></label><label>Résumé<input type=file></label><button>Submit application</button></form></aside>';
 await p.route('https://landoffer.ai/**',r=>r.fulfill({contentType:'text/html; charset=utf-8',body:html}));
 async function career(path,body){
  html='<meta charset=utf-8><title>Careers at LandOffer</title><nav>PRIVATE</nav><main>'+body+'</main>';
  await p.goto('https://landoffer.ai/'+path);
  await p.addScriptTag({content:await readFile('extension/job-description.js','utf8')});
 }
 await career('careers/fullstack','<h1>Full Stack Engineer</h1>'+column+account);
 data=await p.evaluate(()=>einerJobDescription.loadApplication());
 assert.equal(data.company,'LandOffer');assert.equal(data.title,'Full Stack Engineer');
 assert.match(data.description,/useful tools/);assert.match(data.description,/Flexible schedule/);
 assert.doesNotMatch(data.description,/PRIVATE|Submit application/);
 await career('careers/software-engineer','<h2>Software Engineer</h2>'+column.replaceAll('h3','div')+account);
 data=await p.evaluate(()=>einerJobDescription.loadApplication());
 assert.equal(data.company,'LandOffer');assert.equal(data.title,'Software Engineer');
 assert.match(data.description,/Experience with testing/);assert.doesNotMatch(data.description,/PRIVATE/);
 await career('jobs/example/1','<h1>Backend Engineer</h1>'+column+account);
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/title or company/);
 await career('jobs/example/1','<h1>Backend Engineer at Example</h1>'+column+account);
 assert.equal((await p.evaluate(()=>einerJobDescription.capture())).company,'Example');
 await career('careers','<h1>Engineer</h1>'+column+column+account);
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/complete job description/);
 await career('careers/software-engineer','<h1>Software Engineer</h1><p>Experience building reliable browser extensions and collaborating with product teams to develop accessible user interfaces for candidates.</p><div>PRIVATE@example.test</div><div class="account-panel"><p>PRIVATE</p></div>'+account);
 const result=await p.evaluate(()=>{
  const reader=globalThis.einerJobDescription;
  const page=reader.snapshot();
  const posting={title:'Software Engineer',company:'LandOffer',source:'page:astra',description:page.lines[1]};
  const original=reader.accept(page,posting);
  document.querySelector('main p').innerText='Changed job';
  const stale=reader.accept(page,posting);
  let cached;
  try{cached=reader.capture();}catch{cached=null;}
  return {page,original,stale,cached};
 });
 assert.equal(result.original.source,'page:astra');
 assert.doesNotMatch(JSON.stringify(result.page),/PRIVATE/);
 assert.equal(result.stale,null);
 assert.equal(result.cached,null);
 console.log('PASS: complete selected description, metadata fallback, company/title, form exclusion, ambiguous listings and oversized text rejection.');
}finally{await browser.close();}
