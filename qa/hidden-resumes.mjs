// No uploads or remote calls. Synthetic résumé controls in a routed test page.
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<main></main>'}));
 await page.goto('https://careers.example.test/jobs/123/apply');
 for(const name of ['resume-controls','form-controls'])await page.addScriptTag({path:'extension/'+name+'.js'});
 const fixture=html=>page.evaluate(html=>{
  document.querySelector('main').innerHTML='<form id="application"><label>Email<input type=email></label>'+html+'</form>';
 },html);
 const scan=()=>page.evaluate(()=>einerControls.resumeScan().fields);
 const attach=()=>page.evaluate(async()=>{
  const scan=einerControls.resumeScan();
  const result=await einerControls.attachResume({...scan,id:scan.fields[0].id,file:{
   name:'Sample.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')}});
  return result.status;
 });
 const ready=async name=>{
  const fields=await scan();
  assert.equal(fields.length,1,name);
  assert(fields[0].ready,name+JSON.stringify(fields));
  assert.equal(await attach(),'selected',name);
  assert((await scan())[0].existing,name);
 };
 const picker='<label for=f>Résumé</label><input id=f type=file hidden>';
 for(const [name,html] of Object.entries({
  hidden:picker,wrapped:'<label>Curriculum vitae<input type=file style="display:none"></label>',
  accessible:'<div><span id=heading>Upload CV</span><input type=file aria-labelledby=heading style="opacity:0"><button type=button>Browse</button></div>',
  external:'<button type=button aria-controls=f>Attach résumé</button></form><input type=file id=f hidden>',
  portal:'<label for=f>CV</label></form><input type=file id=f hidden form=application>',
  direct:'<button type=button>Upload CV</button><input hidden type=file>',
  dataTarget:'<button type=button data-target="#picker">Upload CV</button><input id=picker type=file hidden>',
  described:'<div><span id=description>Resume</span><input type=file aria-describedby=description hidden><button type=button>Browse</button></div>',
  metadata:'<div><button type=button>Select PDF</button><input type=file name="candidate[resume_file]" hidden></div>',
  sibling:'<div><legend>CV</legend><div><button type=button>Upload</button><input type=file hidden></div></div>',
  only:'</form><form id="apply">'+picker,
 })){
  await fixture(html);
  if(name==='only')await page.evaluate(()=>document.querySelector('form').remove());
  await ready(name);
 }
 await fixture('<div id=component></div>');
 await page.evaluate(html=>document.querySelector('#component').attachShadow({mode:'open'}).innerHTML='<div>'+html+'</div>',picker);
 await ready('open shadow');
 await fixture('<div id=host></div>');
 await page.evaluate(html=>document.querySelector('#host').attachShadow({mode:'closed'}).innerHTML='<div>'+html+'</div>',picker);
 assert.equal((await scan()).length,0);
 await fixture('<iframe></iframe>');
 await page.evaluate(html=>{document.querySelector('iframe').contentDocument.body.innerHTML='<div>'+html+'</div>';},picker);
 await ready('same-origin frame');
 await fixture('<iframe src="https://other.example.test/"></iframe>');
 await page.waitForLoadState('load');
 assert.equal((await scan()).length,0);
 await fixture('<div><button type=button>Upload CV</button></div>');
 await page.evaluate(()=>{const button=document.querySelector('button');button.onclick=()=>setTimeout(()=>{
  button.insertAdjacentHTML('afterend','<input type=file name=cv hidden>');
 },180);});
 assert.equal((await scan())[0].ready,false);
 assert.equal(await page.locator('input[type=file]').count(),0);
 await page.evaluate(()=>einerControls.discoverResume());
 await ready('late picker');
 await fixture('<div data-dropzone>Drop your résumé here</div>');
 await page.evaluate(()=>{document.querySelector('[data-dropzone]').ondrop=e=>{
  e.preventDefault();
  const span=document.createElement('span');span.textContent=e.dataTransfer.files[0].name;
  e.currentTarget.append(span);
 };});
 assert.equal(await attach(),'attached');
 assert((await scan())[0].existing);
 await fixture('<div><label>Resume<input type=file></label><span>Previous.pdf</span></div>');
 assert.equal((await scan())[0].existing,true);
 await assert.rejects(attach(),/changed/);
 await fixture('<label>Résumé<input type=file></label>');
 const old=await page.evaluate(()=>einerControls.resumeScan());
 await fixture('<label>Résumé<input type=file></label>');
 await assert.rejects(page.evaluate(scan=>einerControls.attachResume({...scan,id:scan.fields[0].id}),old),/changed/);
 await fixture(picker+'<label>Other CV<input type=file></label>');
 assert.equal((await scan()).length,2);
 await assert.rejects(attach(),/changed/);
 for(const bad of ['disabled','accept=".docx"']){
  await fixture('<label>Resume<input type=file '+bad+'></label>');
  assert.equal((await scan())[0].ready,false);
  await assert.rejects(attach(),/changed/);
 }
 for(const html of [
  '<label>Cover letter<input type=file name=resume></label>',
  '<label>Additional documents<input type=file hidden></label>',
  '<input type=file name=cv hidden>',
  '<button type=submit>Upload resume</button>',
  '<input type=password>'+picker,
  '<div hidden>'+picker+'</div>',
  '<label>Portfolio or CV<input type=file></label>',
  '<input type=file accept=".pdf">'
 ]){
  await fixture(html);
  assert.equal((await scan()).length,0,html);
 }
 console.log('Hidden, lazy, portal, shadow, frame and drop-only uploads passed. Ambiguous, unrelated and disabled controls rejected.');
}finally{await browser.close();}
