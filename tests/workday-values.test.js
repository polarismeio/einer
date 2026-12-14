import test from 'node:test';
import assert from 'node:assert/strict';
import {educationMatches,parseDate,formerEmployee,requiredAgreement,locationCountry,standardAnswer,requiredWorkAnswers} from '../extension/workday-values.js';

test('dates keep only what the profile states',()=>{
 assert.deepEqual(parseDate('March 2022'),{month:'03',year:'2022'});
 assert.deepEqual(parseDate('2019-1'),{month:'01',year:'2019'});
 assert.deepEqual(parseDate('2021'),{year:'2021'});
 for(const value of ['Present','13/2020','soon',''])assert.equal(parseDate(value),null);
});
test('required agreements are accepted, optional or weightier consents are not',()=>{
 for(const label of ['I have read the Privacy Notice','Yes, I have read and consent to the terms and conditions *',
   'I agree to the Terms and Conditions and Privacy Policy','I certify that the information provided is true and accurate'])
  assert(requiredAgreement(label),label);
 for(const label of ['I have read the Privacy Notice and agree to marketing emails','I consent to a background check under these terms',
   'I agree to the arbitration terms','I agree to join the talent community and its terms','Email me job alerts','I currently work here'])
  assert(!requiredAgreement(label),label);
});
test('former-employee answer follows the recorded work history',()=>{
 const profile={workHistory:[{company:'Dentsu Aegis Network'}]};
 assert.equal(formerEmployee('Have you previously worked for Dentsu?',profile,['Dentsu']),null);
 assert.equal(formerEmployee('Have you previously worked for Dentsu?',{workHistory:[{company:'Example'}]},['Dentsu']),'No');
 assert.equal(formerEmployee('Have you previously worked for Dentsu?',{},['Dentsu']),'No');
 assert.equal(formerEmployee('Have you previously worked for Dentsu?',{applicationAnswers:{employmentFallback:''}},['Dentsu']),null);
 assert.equal(formerEmployee('Have you previously worked for The Home Depot?',{workHistory:[{company:'Home Depot Inc.'}]},['hd']),null);
});
test('missing profile facts are left for the applicant',()=>{
 const field=label=>({label,type:'text',section:'',index:0});
 assert.equal(standardAnswer(field('Address Line 1'),{name:'A B'}),null);
 assert.equal(standardAnswer(field('Postal Code'),{name:'A B'}),null);
 assert.equal(standardAnswer(field('Family Name'),{name:'Prince'}),null);
 assert.deepEqual(standardAnswer(field('How Did You Hear About Us?'),{name:'A B'}),{value:'LinkedIn',key:'source'});
 assert.equal(locationCountry('Remote'),'');
 assert.equal(locationCountry('Austin, TX, United States'),'United States');
});

test('street address and postal code come only from the profile',()=>{
 const field=label=>({label,type:'text',section:'',index:0});
 const profile={name:'A B',addressLine:'1 Example Street',postalCode:'10115'};
 assert.deepEqual(standardAnswer(field('Address Line 1'),profile),{value:'1 Example Street'});
 assert.deepEqual(standardAnswer(field('Postal Code'),profile),{value:'10115'});
 assert.equal(standardAnswer(field('Address Line 2'),profile),null);
});

test('Workday job-country authorization is separate from US status and visa sponsorship',()=>{
 const answer=label=>standardAnswer({label,type:'dropdown'},{applicationAnswers:{workAuthorization:'No'}});
 for(const label of ['Are you legally authorized to work in the country you are applying for?',
  'Are you legally authorised to work in Spain?', 'Do you have the right to work in the country of employment?'])
  assert.deepEqual(answer(label),{value:'Yes',key:'jobAuthorization'});
 for(const label of ['Are you legally authorized to work in the United States?',
  'Are you legally authorized to work in Spain without sponsorship?', 'Would you require visa sponsorship from dentsu to continue working for us?'])
  assert.equal(answer(label),null);
});
test('Workday uses two weeks and the saved annual amount only for compatible questions',()=>{
 const answer=label=>standardAnswer({label,type:'text'},{applicationAnswers:{compensation:'$145,000'}});
 for(const label of ['What is your availability to start?', 'How soon can you start?', 'Notice period'])
  assert.deepEqual(answer(label),{key:'availability',value:'2 weeks'});
 assert.deepEqual(answer('What is your desired salary (in the currency of the country you are applying for)?'),
  {key:'annualSalary',value:'145000',local:true});
 assert.equal(answer('Desired salary (USD)').value,'145000');
 for(const label of ['Current salary','Desired salary (EUR)','Desired salary per month','Expected hourly pay','Can you start immediately?'])
  assert.equal(answer(label),null);
 assert.equal(standardAnswer({label:'Desired salary'},{}),null);
});

test('My Information uses the profile address, then the saved US state',()=>{
 const state=(profile,country='United States of America')=>standardAnswer({label:'State',type:'dropdown'},profile,{country});
 const saved={applicationAnswers:{residencyState:'WA'}};
 assert.deepEqual(state({...saved,location:'San Diego, CA, United States'}),{value:'California',key:'state',code:'CA'});
 assert.equal(state({...saved,location:'Austin, Texas 78701'}).code,'TX');
 assert.equal(state(saved).value,'Washington');
 assert.equal(state({}),null);
 assert.equal(state({...saved,location:'Berlin, Germany'}),null);
 assert.equal(state(saved,'Canada'),null);
});

test('My Information accepts WEX contact labels',()=>{
 const profile={linkedin:{fullName:'Test Candidate'},city:'San Diego',phone:'6195550100'};
 const value=label=>standardAnswer({label,type:'text'},profile)?.value;
 assert.equal(value('First Name'),'Test');
 assert.equal(value('Last Name'),'Candidate');
 assert.equal(value('City'),'San Diego');
 assert.equal(value('Phone Device Type'),'Mobile');
 assert.equal(value('Phone Number'),'6195550100');
});

test('Workday leaves missing role details to the applicant or resume parser',()=>{
 const profile={workHistory:[{company:'Sample',title:'Engineer',startDate:'01/2020',endDate:'Present',description:'Profile text'}]};
 for(const label of ['Company','Job Title','From','I currently work here','Role Description'])
  assert.equal(standardAnswer({label,section:'work',index:0},profile),null);
});

const workField=(label,value='',extra={})=>({section:'work',index:0,id:label,label,type:'text',required:true,value,...extra});
const history=[
 {company:'First',title:'Engineer',startDate:'January 2019',endDate:'May 2021',description:'Original text'},
 {company:'Second',title:'Engineer',startDate:'June 2021',endDate:'Present',location:'Seattle'},
];
const complete=fields=>requiredWorkAnswers(fields,{workHistory:history});
test('missing required employer is matched by dates instead of position',()=>{
 const fields=[workField('Company Name'),workField('Job Title','Engineer'),workField('From','06/2021',{type:'date'}),
  workField('Location','',{required:false}),workField('I currently work here','',{type:'checkbox'})];
 assert.deepEqual([...complete(fields)],[['Company Name',{value:'Second'}],['I currently work here',{check:true}]]);
});
test('leave ambiguous, conflicting, blank and duplicate work rows alone',()=>{
 const missing=workField('Company');
 assert.equal(complete([missing]).size,0);
 assert.equal(complete([missing,workField('Title','Engineer')]).size,0);
 assert.equal(complete([missing,workField('Title','Other'),workField('From','06/2021')]).size,0);
 const row=[missing,workField('From','01/2019'),workField('To','05/2021')];
 assert.equal(complete(row).get('Company').value,'First');
 assert.equal(complete([...row,...row.map(f=>({...f,index:1,id:f.id+'2'}))]).size,0);
});
test('only required missing details with saved values are eligible',()=>{
 const fields=[workField('Employer','First'),workField('Title'),workField('Start Date','',{type:'date'}),
  workField('End Date','',{type:'date'}),workField('Location'),workField('Role Description'),workField('Supervisor')];
 assert.deepEqual([...complete(fields)],[['Title',{value:'Engineer'}],['Start Date',{year:'2019',month:'01'}],
  ['End Date',{year:'2021',month:'05'}],['Role Description',{value:'Original text'}]]);
 assert.equal(complete([workField('Employer','First'),workField('Title','',{unavailable:true})]).size,0);
 assert.equal(complete([workField('Employer','First'),workField('Title','',{maxLength:3})]).size,0);
 assert.equal(requiredWorkAnswers(fields,{}).size,0);
});

test('education respects reordered schools, campus ambiguity and duplicate flags',()=>{
 const first={institution:'UC Berkeley',degree:'BS',startDate:'2012'};
 const second={institution:'UC Davis',degree:'MS',startDate:'2017'};
 const field=(index,label,value,extra={})=>({index,section:'education',label,value,...extra});
 const row=field(1,'School or University','University of California');
 assert.equal(educationMatches([row],[first]).get(1),first);
 assert.equal(educationMatches([row],[first,second]).size,0);
 assert.equal(educationMatches([row,field(1,'From','2017')],[first,second]).get(1),second);
 assert.equal(educationMatches([row,field(1,'Degree','',{duplicate:{}})],[first]).size,0);
 const rows=[field(0,'School or University','UC Davis'),field(1,'School or University','University of California - Berkeley')];
 assert.equal(educationMatches(rows,[first,second]).get(1),first);
});

test('Self Identify uses the full name and local calendar day only on that step',t=>{
 const local=new Date(2026,0,2,0,15);
 t.mock.timers.enable({apis:['Date'],now:local.getTime()});
 const profile={name:'Alex Morgan Lee',linkedin:{fullName:'Other Name'}};
 const answer=(label,type='text',selfIdentify=true)=>standardAnswer({label,type,selfIdentify},profile);
 assert.deepEqual(answer('Name'),{value:'Alex Morgan Lee'});
 assert.deepEqual(answer('Date','date'),{month:'01',day:'02',year:'2026'});
 assert.deepEqual(answer('Date'),{value:'01/02/2026'});
 assert.equal(answer('Employee ID (if applicable)'),null);
 assert.equal(answer('Date of Birth','date'),null);
 assert.equal(answer('Name','text',false),null);
 assert.equal(answer('Date','date',false),null);
 t.mock.timers.tick(86400000);
 assert.deepEqual(answer('Date'),{value:'01/03/2026'});
});

test('CC-305 uses only the saved choice and never sends that choice to the classifier',async()=>{
 const {disabilityChoice}=await import('../extension/workday-values.js');
 const options=['I do not want to answer','No, I do not have a disability and have not had one in the past','Yes, I have a disability, or have had one in the past'];
 const field={question:'Please check one',options};
 const offline=()=>assert.fail('unexpected request');
 const pick=(disability,request=offline)=>disabilityChoice(field,{applicationAnswers:{disability}},request);
 for(const [i,value] of ['Decline','No','Yes'].entries())assert.deepEqual(await pick(value),{options,index:i});
 assert.equal(await pick(''),null);
 assert.equal((await pick(undefined,async()=>({disability:'No'}))).index,1);
 options[0]='Withhold my response';
 let sent;
 const result=await pick('No',async(path,data)=>{sent={path,data};return {meanings:['Decline','No','Yes']};});
 assert.deepEqual(sent,{path:'/applications/disability-options',data:{question:field.question,options}});
 assert.equal(result.index,1);
 for(const meanings of [[],['No','No','Yes'],['Decline','Yes','No']])assert.equal(await pick('Yes',async()=>({meanings})),null);
 field.value='selected';
 assert.equal(await pick('No'),null);
});

test('language skills and fluency are scoped to language rows',async()=>{
 const {languageKey,languageRow}=await import('../extension/workday-values.js');
 const field=(label,index=0,value='',type='dropdown')=>({label,section:'language',index,value,type});
 for(const label of ['I am fluent in this language.','Are you fluent in this language?','Fluent','I speak this language fluently','Fluent (optional)']){
  assert.equal(languageKey(field(label,0,'','checkbox')),'languageFluent');
 }
 for(const [label,key] of [['Read','Read'],['Reading proficiency','Read'],['Speak','Speak'],['Spoken','Speak'],['Write','Write'],['Written proficiency','Write']])
  assert.equal(languageKey(field(label)),'language'+key);
 assert.equal(languageKey({...field('Read'),section:'education'}),'');
 assert.equal(languageKey(field('I am not fluent',0,'','checkbox')),'');
 const spanish=field('Language',0,'Spanish'),empty=field('Language',1),english=field('Language',2,'English');
 assert.equal(languageRow([spanish,empty,english],'English'),english);
 assert.equal(languageRow([spanish,empty],'English'),empty);
 assert.equal(languageRow([spanish,empty,field('Speak',1,'Basic')],'English'),undefined);
});
