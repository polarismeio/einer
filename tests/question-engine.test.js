import test from 'node:test';
import assert from 'node:assert/strict';
import {category,answersFor} from '../extension/questions.js';
import {matchQuestions,rememberQuestions,screeningCandidate} from '../extension/question-engine.js';
import {resolveField} from '../extension/form-assistant.js';

const field=(label,id=1)=>({id,label,type:'select',options:['Yes','No'],status:'manual'});
const profile={id:'test',applicationAnswers:{relocation:'No',contactMethod:'Email',compensation:'130000',drugTest:'Yes',relatives:''}};

test('shared local screening normalizes required markers, punctuation and rewording',async()=>{
 const fields=['Required: Would you consider moving for this role? *','How would you prefer to be contacted?*Required',
  'Would you undergo a pre-employment drug screening if required?', 'Do you currently have the legal right to work in the U.S.?',
  'When could you join our team?', 'Do you have any relatives working at Example?'].map(field);
 let calls=0;
 const offline=async()=>{calls++;throw Error('Unexpected request');};
 const {mapping}=await matchQuestions(fields,profile,null,offline);
 const {answers}=await answersFor(fields,profile,null,offline,mapping);
 assert.deepEqual(answers.map(x=>x.value),['No','Email','Yes','Yes','2 weeks']);
 assert.equal(calls,0);
 assert.equal(screeningCandidate(field('Tool 18')),false);
 assert.equal(screeningCandidate(field('How have you managed a team?')),false);
});

test('resolve choices only when unambiguous, including salary, notice and contact',()=>{
 const get=(label,options)=>resolveField({...field(label),options},profile,true);
 assert.deepEqual(get('How should we reach you?',['Phone','E-mail address']),['E-mail address']);
 assert.equal(get('Preferred contact method',['Email','E-mail']),null);
 assert.deepEqual(get('When can you join us?',['1-2 weeks','2-4 weeks']),['1-2 weeks']);
 assert.deepEqual(get('Desired salary range',['$90K–$100K','120–140k USD']),['120–140k USD']);
 assert.equal(get('Desired salary range',['100k–130k','130k–150k']),null);
 assert.equal(get('Desired salary range',['€110k–€140k']),null);
});

test('screening, general mapping and drafts stay separate and use the selected profile',async()=>{
 const fields=['What channel should we use to contact you?', 'Would moving be possible?', 'What level of annual earnings would you seek?'].map(field);
 fields[0].options=['E-mail address','Phone call'];
 fields[2].options=['Private name','Another name'];
 const sent=[];
 const request=async(path,body)=>{
  sent.push([path,body]);
  return {keys:body.labels.map(q=>q.includes('moving')?'relocation':q.includes('channel')?'contactMethod':'compensation')};
 };
 const {mapping}=await matchQuestions([...fields,field('Enter verification code'),{...field('Can we reach you?'),occupied:true}],profile,null,request);
 assert.equal(sent.length,2);
 assert.deepEqual(sent.find(([p])=>p.endsWith('screening'))[1].labels,[
  fields[0].label+' [Options: E-mail address | Phone call]',fields[1].label+' [Options: Yes | No]']);
 assert.deepEqual(sent.find(([p])=>p.endsWith('screening'))[1].answers,{relocation:'No',contactMethod:'Email'});
 assert.deepEqual(sent.find(([p])=>p.endsWith('map-questions'))[1],{labels:[fields[2].label]});
 const {answers}=await answersFor(fields,profile,null,request,mapping);
 assert.deepEqual(answers.map(a=>a.value),['Email','No','130000']);
});

test('only verified mappings are remembered and a different profile supplies new values',async t=>{
 const storage={};
 const prior=globalThis.chrome;
 globalThis.chrome={storage:{local:{get:async()=>storage,set:async data=>Object.assign(storage,data)}}};
 t.after(()=>{if(prior)globalThis.chrome=prior;else delete globalThis.chrome;});
 const fields=['Would moving be possible?','What channel should we use to contact you?'].map(field);
 const {mapping}=await matchQuestions(fields,profile,null,async()=>({keys:['relocation','contactMethod']}));
 const {answers}=await answersFor(fields,profile,null,null,mapping);
 await rememberQuestions(mapping,[answers[0]]);
 assert.match(JSON.stringify(storage),/"[a-f0-9]{64}":"relocation"/);
 assert.doesNotMatch(JSON.stringify(storage),/moving|possible|No|Email|contactMethod/);
 const other={id:'second',applicationAnswers:{relocation:'Yes'}};
 const again=await matchQuestions(fields,other,null,async()=>{throw Error('offline')});
 assert.equal(again.mapping.size,1);
 assert.deepEqual((await answersFor(fields,other,null,null,again.mapping)).answers.map(a=>a.value),['Yes']);
 other.applicationAnswers.relocation='';
 assert.deepEqual((await answersFor(fields,other,null,null,again.mapping)).answers,[]);
});

test('reject reversed, unrelated or stale model results, mismatched counts and invalid keys',async()=>{
 const labels=['Wouldn’t you consider moving?', 'Are you opposed to relocating?', 'Are you under 18 years old?',
  'Would you need relocation assistance?', 'Are you willing to relocate and travel?', 'What is your previous salary?',
  'Do you need a visa?', 'Can we contact your manager?', 'What is your preferred email address?'];
 const fields=labels.map(field);
 for(const label of labels)assert.equal(category(label),'',label);
 for(const key of ['age18','relocation','workAuthorization','contactMethod','compensation','__proto__']){
  const {mapping}=await matchQuestions(fields,profile,null,async(_,body)=>({keys:body.labels.map(()=>key)}));
  assert.deepEqual([...mapping],[],key);
 }
 const {mapping}=await matchQuestions([field('Would moving be possible?')],profile,null,async()=>({keys:['relocation','contactMethod']}));
 assert.equal(mapping.size,0);
});

test('split long classification batches and isolate unavailable responses',async()=>{
 const fields=Array.from({length:29},(_,i)=>field('What level of annual earnings would you seek for position '+i+'?',i));
 const batches=[];
 const {mapping,failures}=await matchQuestions([...fields,fields[0]],profile,null,async(path,body)=>{
  batches.push(body.labels.length);
  if(batches.length===2)throw Error('offline');
  return {keys:body.labels.map(()=>'compensation')};
 });
 assert.deepEqual(batches,[24,5]);
 assert.equal(mapping.size,24);
 assert.deepEqual([...failures],fields.slice(24).map(f=>f.label));
});

test('saved total pay and extracted base pay remain separate',async()=>{
 const fields=['Desired total annual compensation','Desired annual salary'].map(field);
 const {answers}=await answersFor(fields,profile,{description:'Posting'},async()=>({midpoint:140000}));
 assert.deepEqual(answers.map(a=>a.value),['130000','140000']);
});
