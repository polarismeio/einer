import test from 'node:test';
import assert from 'node:assert/strict';
import {category,usLocation,prompt,answersFor,mapQuestions,serializeContractScope} from '../extension/questions.js';

test('only direct questions use personal preferences',()=>{
 for(const [label,key] of [
  ['Will you now or in the future require visa sponsorship?','sponsorship'],
  ['Do you need employer sponsorship to work in this country?','sponsorship'],
  ['Are you currently located within the United States of America?','location'],
  ['Do you live in the U.S.?','location'],['How would you describe your gender identity?','gender'],
  ['How do you identify racially?','race'],['Sexual orientation','orientation'],
  ['Disability status','disability'],['Are you a veteran or active member of the Armed Forces?','veteran']
 ])assert.equal(category(label),key,label);
 for(const label of ['Can you work without sponsorship?',
   'Are you outside the USA?', 'Are you located in California, US?', 'Are you located in the US or Canada?',
  'Will you require disability accommodations?', 'Are you the spouse of a veteran?',
  'What type of sponsorship will you need?', 'Are you a permanent resident of the US?',
  'Do you require sponsorship or are you authorized to work here?', 'Have you ever had a disability?'])
  assert.equal(category(label),'',label);
});
test('country and state evidence, never a phone or uncertain location',()=>{
 for(const v of ['New York, NY','Austin, Texas','San Francisco Bay Area','Seattle, WA, U.S.A.','United States of America'])assert.equal(usLocation(v),'Yes');
 for(const v of ['Toronto, Canada','Paris, France','United Kingdom'])assert.equal(usLocation(v),'No');
 for(const v of ['', 'Remote','CA','Georgia','Portland','USA / Canada'])assert.equal(usLocation(v),'');
});
test('only required professional free text enters generation, with strict limits',async()=>{
 const field=label=>({label,status:'manual',required:true,freeText:true});
 for(const v of ['What is your salary expectation?','What is your gender?','What is your email address?','What is your visa status?','Do you have experience with Python?'])assert.equal(prompt(field(v)),null);
 const custom=field('Describe your experience in 3 words or less');
 const questions=[custom,field('Why this role?'),field('What is your gender identity?'),{...custom,occupied:true},{...custom,required:false}];
 const {answers,failed}=await answersFor(questions,{id:'a'},{title:'Developer'},async(path,data)=>{
  if(path.endsWith('preferences'))return {gender:'Example'};
  assert.deepEqual(data.questions.map(q=>q.limit),[3,200]);
  return {answers:['one two three four','many '.repeat(201)]};
 });
 assert.equal(failed,true);assert.deepEqual(answers.map(a=>a.key),['gender']);
});

test('Greenhouse wording, per-profile choices, opt-out and local city',async()=>{
 const labels=[
  'If selected for this role, will you require sponsorship in order to be employed?',
  'Are you located within the United States of America?',
  'How would you describe your gender identity? (mark all that apply)',
  'How would you describe your racial/ethnic background? (mark all that apply)',
  'How would you describe your sexual orientation? (mark all that apply)',
  'Do you identify as transgender?',
  'Do you have a disability or chronic condition (physical, visual, auditory, cognitive, mental, emotional, or other) that substantially limits one or more of your major life activities, including mobility, communication (seeing, hearing, speaking), and learning?',
  'Are you a veteran or active member of the United States Armed Forces?',
  'Location (City)'
 ];
 assert.deepEqual(labels.map(category),['sponsorship','location','gender','race','orientation','transgender','disability','veteran','city']);
 const fields=labels.map((label,id)=>({id,label,status:'manual'}));
 const choices={sponsorship:'Yes',location:'Auto',gender:'Woman',race:'',orientation:'Decline',disability:'',veteran:'No'};
 const profile={city:'Toronto',location:'Ontario, Canada',applicationAnswers:choices};
 const local=()=>{assert.fail('A profile answer must not need a network request');};
 const first=await answersFor(fields,profile,null,local);
 assert.deepEqual(first.answers.map(a=>a.value),['Yes','No','Woman','Decline','No','Toronto']);
 const second=await answersFor(fields,{...profile,applicationAnswers:{...choices,transgender:'Decline',location:'Yes'}},null,local);
 assert.equal(second.answers.find(a=>a.key==='location').value,'Yes');
 assert.equal(second.answers.find(a=>a.key==='transgender').value,'Decline');
});
test('intersect employer word range with personal cap',()=>{
 for(const label of [
  'Describe a recent change you shipped to production using Claude Code or another agentic coding tool. What did you ask the tool to do, what did it get wrong or miss, and how did you catch it before it shipped? (150–250 words)',
  'Tell us about a production issue you personally helped resolve in a Rails, React, or similar web application. What was the first sign something was wrong, how did you narrow down the cause, and what did you change afterward so it wouldn’t happen again? (150-250 words)'
 ]){
  assert.deepEqual(prompt({label,required:true,freeText:true}),{label,minimum:150,limit:200,characters:4000});
 }
 assert.equal(prompt({label:'Describe your project (250 to 300 words)',required:true,freeText:true}),null);
});

test('city wording and state hints stay local',async()=>{
 const fields=['Location (City)*','Current location (city)','Town / City','Which city do you reside in?'].map((label,id)=>({label,id,status:'manual'}));
 const result=await answersFor(fields,{city:'Austin',location:'Austin, TX'},null,()=>assert.fail('unexpected network request'));
 assert.equal(result.answers.length,fields.length);
 for(const answer of result.answers){
  assert.equal(answer.value,'Austin');
  assert.deepEqual(answer.regions,['texas','tx']);
 }
 assert.equal(category('Which city would you relocate to?'),'');
});

test('permanent residence is explicitly selected and independent of city',async()=>{
 const field={id:'state',label:'In which state do you hold permanent residency?*',status:'manual'};
 const profile={location:'Austin, TX',city:'Austin'};
 const offline=()=>assert.fail('state should stay local');
 assert.deepEqual((await answersFor([field],profile,null,offline)).answers,[]);
 profile.applicationAnswers={residencyState:'NY'};
 assert.equal((await answersFor([field],profile,null,offline)).answers[0].value,'New York');
 assert.equal(category('State of permanent residence'),'residencyState');
 assert.equal(category('Are you a permanent resident of the United States?'),'');
});

test('contract N/A respects employer, saved exclusions and current work',async()=>{
 const field={id:'contract',label:'Are you currently employed by Maven Clinic in a contracted capacity? If so, please list current role.',freeText:true,status:'manual'};
 const job={company:'Maven Clinic',description:'unrelated job details'};
 const offline=()=>assert.fail('unexpected API request');
 const answer=async (profile,company=job.company)=> (await answersFor([field],profile,{company},offline)).answers;
 assert.equal((await answer({}))[0].value,'N/A');
 assert.equal((await answer({applicationAnswers:{contractNA:'N/A'}}))[0].value,'N/A');
 assert.deepEqual(await answer({applicationAnswers:{contractNA:'N/A'},workHistory:[{company:'Maven Clinic'}]}),[]);
 assert.equal((await answersFor([field],{},undefined,offline)).answers[0].value,'N/A');
 assert.equal((await mapQuestions([field],offline)).size,0);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:''}},''),[]);
 assert.deepEqual(await answer({workHistory:[{company:'Maven Clinic'}]},''),[]);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:''}}),[]);
 assert.deepEqual(await answer({},'Other Co'),[]);
 assert.deepEqual(await answer({workHistory:[{company:'Maven Clinic',endDate:'Present'}]}),[]);
 field.label='Are you currently employed by Maven Clinic in a contracted capacity? If yes, please list your current role. *';
 assert.equal((await answer({},''))[0].value,'N/A');
 field.label='If currently contracted by Maven Clinic, give your position.';
 const result=await answersFor([field],{email:'private'},job,async(path,data)=>{
  assert.equal(path,'/applications/contract-question');
  assert.deepEqual(data,{company:job.company,label:field.label});
  return {currentContractRole:true};
 });
 assert.equal(result.answers[0].value,'N/A');
 assert.deepEqual((await answersFor([field],{},job,async()=>({currentContractRole:false}))).answers,[]);
});

test('referrals, Hispanic/Latino and veteran defaults are independent and editable',async()=>{
 const fields=['Referrals','Were you referred by an employee?','Are you Hispanic/Latino?', 'Veteran status']
   .map((label,id)=>({id,label,status:'manual'}));
 const get=async applicationAnswers=>(await answersFor(fields,{applicationAnswers},null,()=>assert.fail('local only'))).answers.map(a=>a.value);
 assert.deepEqual(await get({}),['N/A','No','No','No']);
 assert.deepEqual(await get({referral:'Taylor',hispanic:'Yes',veteran:'Decline'}),['Taylor','Yes','Yes','Decline']);
 assert.deepEqual(await get({referral:'',hispanic:'',veteran:''}),[]);
 assert.equal(category("Referrer's name"),'referral');
 assert.equal(category('Referrer email'),'');
 assert.equal(category('How did you hear about us?'),'');
});

test('salary midpoint wins and the profile amount is fallback only',async()=>{
 const fields=['What is your expected compensation?', 'Desired annual base salary (USD)'].map((label,id)=>({label,id,status:'manual'}));
 const profile={applicationAnswers:{compensation:'145000'}};
 const job={description:'Annual base salary $140k to $180k',company:'Example'};
 const values=async fn=>(await answersFor(fields,profile,job,fn)).answers.map(a=>a.value);
 let calls=0;
 assert.deepEqual(await values(async(path,data)=>{
  calls++;
  assert.equal(path,'/applications/compensation');
  assert.deepEqual(data,{description:job.description});
  return {midpoint:160000};
 }),['160000','160000']);
 assert.equal(calls,1);
 assert.deepEqual(await values(async()=>({midpoint:null})),['145000','145000']);
 assert.deepEqual(await values(async()=>{throw Error('offline')}),['145000','145000']);
 profile.applicationAnswers.compensation='';
 assert.deepEqual(await values(async()=>({midpoint:null})),[]);
 for(const label of ['Expected hourly compensation','Current salary','What is your expected total compensation?',
  'Is your desired salary within the posted range?', 'Desired salary (CAD)'])assert.equal(category(label),'',label);
});

test('work authorization, citizenship and compensation are independent',async()=>{
 const labels=['Are you authorized to work lawfully in the United States for Stoke Space?',
   'Are you a US citizen?', 'What are your compensation expectations for this role?'];
 assert.deepEqual(labels.map(category),['workAuthorization','citizenship','compensation']);
 assert.equal(category('Are you legally authorized to work in the US?'),'workAuthorization');
 const fields=labels.map((label,id)=>({label,id,status:'manual'}));
 const offline=()=>assert.fail('unexpected request');
 const saved={citizenship:'No',workAuthorization:'Yes',compensation:'160000'};
 const run=async applicationAnswers=>(await answersFor(fields,{applicationAnswers},null,offline)).answers.map(a=>a.value);
 assert.deepEqual(await run(saved),['Yes','No','160000']);
 assert.deepEqual(await run({}),['Yes','Yes']);
 assert.deepEqual(await run({citizenship:'No',workAuthorization:''}),['No']);
 assert.deepEqual(await run({citizenship:'',workAuthorization:'No'}),['No']);
});

test('label-only mapping handles unfamiliar pay wording and rejects conflicting suggestions',async()=>{
 const fields=['What level of annual earnings would you seek?', 'Are you a US citizen?',
 'Expected hourly pay?', 'Can you work without sponsorship in the US?', 'What is your total compensation?',
 'Are you authorized to work in Canada?', 'Are you employed?'].map((label,id)=>({id,label,status:'manual'}));
 const result=await mapQuestions([...fields,{label:'private',status:'manual',occupied:true}],async(path,payload)=>{
  assert.equal(path,'/applications/map-questions');
  assert.deepEqual(payload,{labels:fields.map(f=>f.label)});
  return {keys:['compensation','workAuthorization','compensation','workAuthorization','compensation','workAuthorization','manual']};
 });
 assert.deepEqual([...result],[[fields[0].label,'compensation']]);
 assert.equal((await mapQuestions(fields,async()=>{throw Error('offline')})).size,0);
});

test('U.S. person uses a separate local choice even after a long export definition',async()=>{
 const label='For export controls, '+ 'eligibility information '.repeat(25)+'Are you a U.S. person?*';
 const fields=[{label,status:'manual',id:'export'}];
 const offline=()=>assert.fail('local only');
 assert.equal((await mapQuestions(fields,offline)).size,0);
 for(const choice of [undefined,'Yes','No','']){
  const saved={citizenship:'No',workAuthorization:'No',usPerson:choice};
  const {answers}=await answersFor(fields,{applicationAnswers:saved},null,offline);
  assert.deepEqual(answers.map(a=>a.value),choice===''?[]:[choice??'Yes']);
 }
 for(const q of ['Are you a U.S. person?', 'Do you qualify as a “US person” under ITAR?'])
  assert.equal(category(q),'usPerson');
 for(const q of ['Are you a U.S. person for tax purposes?', 'Are you a non-U.S. person?',
  'Do you certify that you are a U.S. person?', 'Are you a U.S. person or eligible for a license?',
  'Will you need an export license if you are not a U.S. person?'])assert.equal(category(q),'',q);
});

test('contract defaults follow the employer on this application',async()=>{
 const field={id:'role',freeText:true,status:'manual',label:'Are you currently a contractor with Example Robotics? If yes, provide your current job title.'};
 const answer=async (profile={},company='Example Robotics, Inc.',f=field)=>
  (await answersFor([f],profile,{company},()=>assert.fail('expected local answer'))).answers.map(a=>a.value);
 assert.deepEqual(await answer(),['N/A']);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:'Maven Clinic'}}),['N/A']);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:serializeContractScope('Maven Clinic')}}),[]);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:'Other; Test'}}),[]);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:'Other; Example Robotics'}}),['N/A']);
 assert.deepEqual(await answer({applicationAnswers:{contractNA:''}}),[]);
 assert.deepEqual(await answer({workHistory:[{company:'Example Robotics LLC'}]}),[]);
 assert.deepEqual(await answer({},'Another Company'),[]);
 assert.deepEqual(await answer({},undefined,{...field,occupied:true}),[]);
 assert.deepEqual(await answer({},'Bright Health',{...field,label:'Are you currently working for Bright Health as a contractor? If so, specify your position.'}),['N/A']);
 assert.deepEqual(await answer({},'Bright Health',{...field,label:'Are you currently contracted by Bright Health? If so, please list your role.'}),['N/A']);
});

test('work arrangement defaults to Remote, respects overrides and avoids relocation questions',async()=>{
 const field={id:'office',label:'In office/hybrid/remote preference',status:'manual',choiceControl:true};
 const get=async applicationAnswers=>(await answersFor([field],{applicationAnswers},null,()=>assert.fail('local only'))).answers.map(a=>a.value);
 assert.deepEqual(await get({}),['Remote']);
 assert.deepEqual(await get({workArrangement:'Hybrid'}),['Hybrid']);
 assert.deepEqual(await get({workArrangement:''}),[]);
 assert.equal(category('Are you willing to relocate to an office location?'),'');
 assert.equal(category('Can you work hybrid three days per week?'),'');
});

test('eligibility questions use independent local defaults and honor profile overrides',async()=>{
 const fields=['Are you 18 years of age or older?*','Do you have a high school diploma or GED?*',
  'Are you legally authorized to work in the United States?*'].map((label,id)=>({label,id,status:'manual'}));
 const run=async applicationAnswers=>(await answersFor(fields,{applicationAnswers},null,()=>assert.fail('unexpected request'))).answers.map(a=>a.value);
 assert.deepEqual(await run(undefined),['Yes','Yes','Yes']);
 assert.deepEqual(await run({age18:'No',highSchoolDiploma:'',workAuthorization:'No'}),['No','No']);
 assert.deepEqual(await run({age18:'',highSchoolDiploma:'No',workAuthorization:'Yes'}),['No','Yes']);
 assert.equal(category('Are you at least 18 years old?'),'age18');
 assert.equal(category('Do you have a high school diploma/G.E.D.?'),'highSchoolDiploma');
 for(const label of ['Are you under 18?', 'Are you 21 or older?', 'Do you have a high school diploma and a license?'])assert.equal(category(label),'');
});

test('postal code labels use the profile verbatim without a model request',async()=>{
 const fields=['ZIP','ZIP code*','Postal / ZIP code','Zip / Postal Code','Postcode','Postal Code (ZIP)',
  'What is your current postal code?', 'zip_code'].map((label,id)=>({label,id,status:'manual'}));
 const offline=()=>assert.fail('unexpected request');
 assert.equal((await mapQuestions(fields,offline)).size,0);
 for(const postalCode of ['02108','SW1A 1AA','02108-1234']){
  const {answers}=await answersFor(fields,{postalCode},null,offline);
  assert.deepEqual(answers.map(a=>a.value),fields.map(()=>postalCode));
 }
 assert.deepEqual((await answersFor(fields,{},null,offline)).answers,[]);
 for(const label of ['Employer ZIP code','Verification code','City / Postal Code','School postcode'])assert.equal(category(label),'');
});

test('working in the US without sponsorship combines both profile answers',async()=>{
 const field={label:'Are you legally authorized to work in the United States without sponsorship?',status:'manual',choiceControl:true};
 for(const [workAuthorization,sponsorship,expected] of [['Yes','No','Yes'],['Yes','Yes','No'],['No','No','No'],['Yes','Default',undefined]]){
  const {answers}=await answersFor([field],{applicationAnswers:{workAuthorization,sponsorship}},null,async()=>({}));
  assert.equal(answers[0]?.value,expected);
 }
});

test('written cover letters use 100–150 words even for optional questions',()=>{
 const field={label:'Cover letter',required:true,freeText:true,maxLength:900};
 for(const label of ['Cover letter','Cover letter (optional)','Please enter your cover letter','Your cover letter *']){
  const q=prompt({...field,label,required:false});
  assert.equal(q.characters,900);
  assert.equal(q.minimum,100);
  assert.equal(q.limit,150);
 }
 assert.equal(prompt({...field,freeText:false,type:'file'}),null);
 assert.equal(prompt({...field,label:'Cover letter URL'}),null);
});

test('technical email metrics can be drafted while contact requests remain private',()=>{
 const draft=label=>prompt({label,freeText:true,required:true});
 for(const label of ['How would you measure email engagement?', 'How would you build an email list?'])
  assert.ok(draft(label),label);
 for(const label of ['Where should we email you?', 'Share your email list and describe your approach.', 'How do you build an email list? Include your email address.'])
  assert.equal(draft(label),null,label);
});

test('timezone questions stay local even when required and free text',()=>{
 assert.equal(prompt({label:'Which time zone do you work from?',required:true,freeText:true}),null);
});
