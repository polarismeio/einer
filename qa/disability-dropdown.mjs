import assert from 'node:assert/strict';
import {answersFor} from '../extension/questions.js';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const question='Do you have a disability or chronic condition (physical, visual, auditory, cognitive, mental, emotional, or other) that substantially limits one or more of your major life activities, including mobility, communication (seeing, hearing, speaking), and learning?';
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const page=await browser.newPage();
 await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:'<form id="application-form"></form>'}));
 await page.goto('https://job-boards.greenhouse.io/example/jobs/1');
 await page.addScriptTag({path:'extension/greenhouse-form.js'});
 const cases=[
  ['native','No',['Yes','No','Prefer not to answer'],'No'],
  ['combo','No',['Yes','No','I prefer not to answer'],'No'],
  ['combo','No',['Yes','No, I do not have a disability or chronic condition'],'No, I do not have a disability or chronic condition'],
  ['combo','No',['Yes','No, I do not identify as a person with a disability'],'No, I do not identify as a person with a disability'],
  ['combo','No',['Yes','I do not wish to answer'],''],
  ['combo','No',['No, I do not have a disability','No, I do not identify as an individual with a disability'],''],
  ['combo','No',['Yes','No, I do not have a disability but I have a chronic condition'],''],
  ['combo','Yes',['Yes, I have a disability or chronic condition','No'],'Yes, I have a disability or chronic condition'],
  ['combo','No',['No','No'],''],
  ['combo','Decline',['Yes','No','I do not wish to answer'],'I do not wish to answer'],
  ['combo','',['Yes','No'],''],
  ['combo','Yes',['Yes','No'],'Yes']
 ];
 for(const [type,value,choices,expected] of cases){
  const scan=await page.evaluate(({type,choices,question})=>{
   const form=document.querySelector('form');
   form.innerHTML='<div class="select"><label>'+question+'</label><div class="select-shell"></div></div>';
   const shell=form.querySelector('.select-shell');
   if(type==='native'){
    shell.innerHTML='<select><option value="">Select...</option></select>';
    for(const text of choices)shell.firstChild.add(new Option(text,text));
   }else{
    shell.innerHTML='<div class="select__control"><input readonly role="combobox" aria-label="Select..." aria-controls="items"></div>';
    shell.firstChild.onmousedown=()=>{
     const list=document.createElement('div');list.id='items';
     setTimeout(()=>{
      for(const text of choices){
       const node=document.createElement('div');node.setAttribute('role','option');node.textContent=text;
       node.onclick=()=>{const out=document.createElement('span');out.className='select__single-value';out.textContent=text;shell.append(out);list.remove();};
       list.append(node);
      }
      document.body.append(list);
     },75);
    };
   }
   document.getElementById('items')?.remove();
   return einerGreenhouse.scan();
  },{type,choices,question});
  const {answers}=await answersFor(scan.fields,{applicationAnswers:{disability:value}},null,()=>assert.fail('Unexpected API request'));
  const result=await page.evaluate(async data=>{
   const next=await einerGreenhouse.answerQuestions(data);
   return {text:document.querySelector('select')?.value||document.querySelector('.select__single-value')?.textContent||'',verified:next.fields[0].status==='filled'};
  },{...scan,owner:'fixture',answers});
  assert.deepEqual(result,{text:expected,verified:!!expected},type+' '+choices.join(','));
 }
 console.log('PASS: exact disability prompt, native and delayed dropdowns, stored choices, ambiguous and absent options, no API calls.');
}finally{await browser.close();}
