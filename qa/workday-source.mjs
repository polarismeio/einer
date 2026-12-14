import assert from 'node:assert/strict';
import {standardAnswer} from '../extension/workday-values.js';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chromium'});
try{
 const page=await browser.newPage();
 await page.setContent('<div data-automation-id="formField-source" data-einer-field="1"><label>How Did You Hear About Us?</label><div data-automation-id="multiSelectContainer"><input data-automation-id="searchBox"></div></div>');
 await page.addScriptTag({path:'dist/application-options.js'});
 await page.addScriptTag({path:'dist/workday-form.js'});
 const answer=standardAnswer({label:'How Did You Hear About Us?'},{});
 for(const mode of ['direct','menu','missing']){
  const result=await page.evaluate(async({mode,answer})=>{
   const input=document.querySelector('input');
   input.parentNode.replaceChildren(input);
   input.value='';
   let query='';
   input.onkeydown=e=>{
    if(e.key!=='Enter')return;
    query=input.value;
    const commit=value=>{
     input.value='';
     const pill=document.createElement('div');
     pill.dataset.automationId='selectedItem';pill.textContent=value;input.after(pill);
    };
    if(mode==='direct')return commit(query);
    const menu=document.createElement('div');menu.role='listbox';input.after(menu);
    for(const name of mode==='missing'?['LinkedIn Recruiter','Website']:['LinkedIn Recruiter','LinkedIn']){
     const item=document.createElement('div');item.role='option';item.textContent=name;
     item.onclick=()=>{menu.remove();commit(name);};menu.append(item);
    }
   };
   const status=await einerWorkdayForm.fill('1',answer);
   const selected=document.querySelector('[data-automation-id=selectedItem]')?.textContent;
   return [query,status,selected||'',selected?await einerWorkdayForm.fill('1',answer):''];
  },{mode,answer});
  assert.deepEqual(result,mode==='missing'?['LinkedIn','unmatched','','']:['LinkedIn','filled','LinkedIn','kept']);
  console.log('PASS',mode);
 }
}finally{await browser.close();}
