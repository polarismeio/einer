const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const p=await browser.newPage();let html='';
 await p.route('https://job-boards.greenhouse.io/**',r=>r.fulfill({contentType:'text/html',body:html}));
 async function load(body){html=body;await p.goto('https://job-boards.greenhouse.io/ritual/jobs/1');await p.addScriptTag({content:await readFile('extension/job-description.js','utf8')});}
 const description='<h2>Responsibilities</h2><p>Build reliable Python and FastAPI services with MongoDB and AWS. Collaborate with engineering teams to deploy and maintain production systems.</p><h2>Benefits</h2><p>Flexible work and learning budget.</p>';
 await load('<title>Job Application for Backend Engineer at Ritual</title><h1>Backend Engineer</h1><div class="job__description">'+description+'<form><label>PRIVATE FORM TEXT<input value="PRIVATE VALUE"></label></form></div><footer>PRIVATE FOOTER</footer>');
 let data=await p.evaluate(()=>einerJobDescription.capture());
 assert.equal(data.company,'Ritual');assert.match(data.description,/Flexible work/);assert.match(data.description,/MongoDB/);assert(!data.description.includes('PRIVATE'));
 // Structured HTML metadata is parsed inertly and includes the end of the description.
 await load('<script type="application/ld+json">'+JSON.stringify({'@type':'JobPosting',title:'Backend Engineer',hiringOrganization:{name:'Ritual'},description})+'</script>');
 data=await p.evaluate(()=>einerJobDescription.capture());assert.equal(data.source,'JobPosting.description');assert.match(data.description,/learning budget/);
 await load('<h1>Careers</h1><script type="application/ld+json">'+JSON.stringify([{'@type':'JobPosting',title:'One',description},{'@type':'JobPosting',title:'Two',description}])+'</script>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/one specific job/);
 await load('<title>Job Application for Engineer at Ritual</title><h1>Engineer</h1><div class="job__description">'+'x'.repeat(150001)+'</div>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/too large/);
 await load('<h1>Missing description</h1><form><textarea>Do not upload this</textarea></form>');
 await assert.rejects(()=>p.evaluate(()=>einerJobDescription.capture()),/complete job description/);
 console.log('PASS: complete selected description, metadata fallback, company/title, form exclusion, ambiguous listings and oversized text rejection.');
}finally{await browser.close();}
