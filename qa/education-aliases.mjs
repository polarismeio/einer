import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright');
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
const degrees=["Associate's Degree","Bachelor's Degree",'Doctor of Medicine (M.D.)','Doctor of Philosophy (Ph.D.)',"Engineer's Degree",'High School','Juris Doctor (J.D.)','Master of Business Administration (M.B.A.)',"Master's Degree",'Other'];
try {
 const page=await browser.newPage();
 await page.route('https://job-boards.greenhouse.io/**',async route=>route.fulfill({contentType:'text/html',body:await readFile('qa/fixtures/greenhouse-selects.html','utf8')}));
 async function setup(schools=['University of California - Berkeley']) {
  await page.goto('https://job-boards.greenhouse.io/example/jobs/1');
  await page.evaluate(({schools,degrees})=>{
   window.schoolOptions=schools.map(text=>({text}));window.degreeOptions=degrees.map(text=>({text}));
   document.querySelector('.education--form').remove();count=0;add();
  },{schools,degrees});
  await page.addScriptTag({content:await readFile('extension/greenhouse-form.js','utf8')});
 }
 async function fill(values) {
  return page.evaluate(values=>{const s=einerGreenhouse.scan();return einerGreenhouse.fill({...s,owner:'test',fields:s.fields.filter(f=>f.kind in values).map(f=>({id:f.id,value:values[f.kind],institution:'UC Berkeley'}))})},values);
 }
 await setup();
 await page.evaluate(()=>{window.schoolInputs=[];document.querySelector('#school--0').addEventListener('input',e=>window.schoolInputs.push(e.target.value))});
 let result=await fill({institution:'UC Berkeley',degree:'BEng',discipline:'Computer Science'});
 assert.deepEqual(await page.evaluate(()=>window.schoolInputs),['','B','Be','Ber','Berk','Berke','Berkel','Berkele','Berkeley']);
 for(const kind of ['institution','degree','discipline'])assert.equal(result.fields.find(f=>f.kind===kind).status,'filled',kind);
 assert.equal(await page.locator('#school--0').evaluate(el=>el.closest('.select-shell').querySelector('.select__single-value').textContent),'University of California - Berkeley');
 for(const [value,expected] of [['A.S.',degrees[0]],['B.Sc.',degrees[1]],['M.D.',degrees[2]],['Ph.D.',degrees[3]],["Engineer's Degree",degrees[4]],['High school diploma',degrees[5]],['J.D.',degrees[6]],['MBA',degrees[7]],['M.Sc.',degrees[8]],['Other','Other']]) {
  result=await fill({degree:value});assert.equal(result.fields.find(f=>f.kind==='degree').status,'filled',value);
  assert.equal(await page.locator('#degree--0').evaluate(el=>el.closest('.select-shell').querySelector('.select__single-value').textContent),expected);
 }
 await setup(['University of California - Los Angeles']);
 result=await fill({institution:'UC Berkeley'});assert.notEqual(result.fields.find(f=>f.kind==='institution').status,'filled');
 for(const schools of [['UC Berkeley','University of California - Berkeley'],['University of California - Berkeley','UC Berkeley']]){
  await setup(schools);
  result=await fill({institution:'UC Berkeley'});
  assert.equal(result.fields.find(f=>f.kind==='institution').status,'filled');
  assert.equal(await page.locator('#school--0').evaluate(el=>el.closest('.select-shell').querySelector('.select__single-value').textContent),schools[0]);
 }
 await setup();
 await page.evaluate(()=>{
  document.querySelector('#degree--0').closest('.select-shell').remove();
  document.querySelector('.education--form').insertAdjacentHTML('beforeend',`<label for="native-degree">Degree</label><select id="native-degree"><option value="">Select</option><option disabled value="disabled">BSc</option><option value="first">Bachelor's Degree</option><option value="second">BSc</option></select>`);
 });
 await fill({degree:'BSc'});
 assert.equal(await page.locator('#native-degree').inputValue(),'first');
 await setup();result=await fill({degree:'Doctorate'});assert.notEqual(result.fields.find(f=>f.kind==='degree').status,'filled');
 await setup();
 await page.evaluate(()=>document.querySelector('#school--0').addEventListener('beforeinput',event=>{if(event.data==='B')event.preventDefault()}));
 result=await fill({institution:'UC Berkeley'});assert.notEqual(result.fields.find(f=>f.kind==='institution').status,'filled');
 assert.equal(await page.locator('#school--0').inputValue(),'');
 await setup();
 await page.evaluate(()=>document.querySelector('#school--0').addEventListener('keydown',event=>{if(event.key==='B')event.preventDefault()}));
 result=await fill({institution:'UC Berkeley'});assert.notEqual(result.fields.find(f=>f.kind==='institution').status,'filled');
 assert.equal(await page.locator('#school--0').inputValue(),'');
 await setup();
 await page.evaluate(()=>document.querySelector('#school--0').addEventListener('input',event=>{if(event.target.value==='Be')document.querySelector('#first_name').focus()}));
 result=await fill({institution:'UC Berkeley',degree:'BSc'});assert.notEqual(result.fields.find(f=>f.kind==='institution').status,'filled');
 assert.notEqual(result.fields.find(f=>f.kind==='degree').status,'filled');
 assert.equal(await page.locator('#school--0').inputValue(),'Be');
 assert.equal(await page.evaluate(()=>Boolean(window.submitted)),false);
 console.log('PASS: Berkeley alias commits school and dependent education, ten degree categories, wrong-campus rejection, first matching school and degree, ambiguous doctorate review, progressive input, cancelled input and focus interruption, no submission.');
} finally {await browser.close()}
