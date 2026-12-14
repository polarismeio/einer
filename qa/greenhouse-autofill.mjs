const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const b=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
try{
 const p=await b.newPage();await p.route('https://job-boards.greenhouse.io/**',async r=>r.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse.html','utf8')}));await p.goto('https://job-boards.greenhouse.io/example/jobs/1');
 await p.addScriptTag({content:await readFile('extension/greenhouse-form.js','utf8')});
 const initial=await p.evaluate(()=>einerGreenhouse.scan());assert.equal(initial.fields.length,12);assert(!initial.fields.some(f=>f.label==='Resume'));
 const fill=async values=>p.evaluate(async values=>{const scan=einerGreenhouse.scan();return einerGreenhouse.fill({documentKey:scan.documentKey,url:scan.url,owner:'fixture',fields:scan.fields.filter(f=>f.kind in values).map(f=>({id:f.id,value:values[f.kind]}))})},values);
 let result=await fill({firstName:'James',lastName:'Han',email:'james@example.test',phone:'+4412345678',linkedinUrl:'https://linkedin.com/in/james',github:'https://github.com/james'});
 assert.equal(result.fields.filter(f=>f.status==='filled').length,5);assert.equal(await p.locator('#github').inputValue(),'');assert.notEqual(result.fields.find(f=>f.kind==='github').status,'filled');
 assert.equal(await p.evaluate(()=>Boolean(window.submitted)),false);assert.equal(await p.locator('#resume').evaluate(el=>el.files.length),0);assert.equal(await p.locator('#consent').isChecked(),false);
 await p.locator('#phone').fill('note+4412345678');await fill({phone:'+44999999'});assert.equal(await p.locator('#phone').inputValue(),'note+4412345678');
 await p.locator('#email').fill('');result=await fill({email:'invalid'});assert.equal(result.fields.find(f=>f.kind==='email').status,'failed');assert.equal(await p.locator('#email').inputValue(),'');result=await fill({email:'fixed@example.test'});assert.equal(result.fields.find(f=>f.kind==='email').status,'filled');
 await p.evaluate(()=>history.pushState({},'','/example/jobs/2'));assert(await p.evaluate(async old=>{try{await einerGreenhouse.fill({...old,owner:'fixture',fields:[]});return false}catch{return true}},initial));
 await p.evaluate(()=>{const input=document.createElement('input');input.id='new';const label=document.createElement('label');label.htmlFor='new';label.textContent='New question';document.forms[0].append(label,input)});assert((await p.evaluate(()=>einerGreenhouse.scan())).fields.some(f=>f.label==='New question'));
 await p.evaluate(()=>{const select=document.createElement('select');select.id='country';select.innerHTML='<option value="US">United States +1</option><option value="CA" selected>Canada +1</option>';const label=document.createElement('label');label.htmlFor='country';label.textContent='Country';document.forms[0].prepend(label,select);document.querySelector('#phone').value=''});
 const fillPhone=()=>p.evaluate(()=>{const s=einerGreenhouse.scan();return einerGreenhouse.fill({documentKey:s.documentKey,url:s.url,owner:'fixture',fields:s.fields.filter(f=>['phoneCountry','phone'].includes(f.kind)).map(f=>({id:f.id,value:f.kind==='phoneCountry'?'Canada (+1)':'4165550198',country:'CA',code:'+1'}))})});
 await fillPhone();assert.equal(await p.locator('#country').inputValue(),'CA');assert.equal(await p.locator('#phone').inputValue(),'4165550198');
 await p.locator('#country').selectOption('US');await p.locator('#phone').fill('');await fillPhone();assert.equal(await p.locator('#country').inputValue(),'US');assert.equal(await p.locator('#phone').inputValue(),'');
 console.log('PASS: discovery, file/hidden exclusion, verified text fills, rejected values, manual preservation, native validation, dynamic fields, stale-document rejection and no submission.');
}finally{await b.close()}
