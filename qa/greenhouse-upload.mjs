const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import assert from 'node:assert/strict';
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<form id="application-form"><div class="file-upload" aria-labelledby="upload-label-resume"><div id="upload-label-resume">Resume/CV</div><div class="file-upload__wrapper"><input type="file" id="resume" accept=".pdf,.docx"></div></div><input type="file" id="cover_letter"></form>'}));
 const bytes=await page.pdf();
 for(const mode of ['success','rejected','other','reset','substitute']){
  await page.goto('https://job-boards.greenhouse.io/example/jobs/1');
  await page.addScriptTag({path:'extension/greenhouse-form.js'});
  const result=await page.evaluate(async({file,mode})=>{
   const scan=einerGreenhouse.resumeScan();
   if(mode==='substitute')document.querySelector('#resume').oninput=event=>{
    const fake=new DataTransfer();
    fake.items.add(new File([new Uint8Array(file.size)],file.name,{type:file.mimeType}));
    event.target.files=fake.files;
   };
   document.querySelector('#resume').onchange=event=>{
    const name=event.target.files[0].name,wrapper=event.target.parentElement;
    wrapper.innerHTML='<div role="progressbar"></div>';
    setTimeout(()=>{
     if(mode==='rejected')wrapper.innerHTML='<div role="alert">PDF rejected</div>';
     else if(mode==='reset')wrapper.innerHTML='<input id="resume" type="file">';
     else{
      wrapper.innerHTML='<div class="file-upload__filename"></div>';
      wrapper.firstChild.textContent=mode==='success'?name:'Other.pdf';
     }
    },750);
   };
   try{return await einerGreenhouse.attachResume({...scan,id:scan.fields[0].id,file});}
   catch(error){return {error:error.message};}
  },{mode,file:{name:'Example.pdf',size:bytes.length,mimeType:'application/pdf',base64:bytes.toString('base64')}});
  if(mode==='success')assert.equal(result.status,'attached');
  else assert.match(result.error,{substitute:/selection changed/,rejected:/PDF rejected/,other:/different resume/,reset:/reset the upload/}[mode]);
  assert.equal(await page.locator('#cover_letter').evaluate(el=>el.files.length),0);
 }
 console.log('PASS: delayed Greenhouse filename confirmation, rejected and reset uploads, mismatched file and cover-letter isolation.');
}finally{await browser.close();}
