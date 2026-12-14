import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({executablePath:process.env.EINER_CHROME,channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 await page.route('**/*',async route=>{
  const path=new URL(route.request().url()).pathname;
  if(/^\/[a-z-]+\.js$/.test(path))return route.fulfill({contentType:'application/javascript',body:await readFile('extension'+path)});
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
    return {items:payload.fields.map(f=>({id:f.id,values:answers[f.label]||[]}))};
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
}finally{await browser.close();}
