import test from 'node:test';
import assert from 'node:assert/strict';
import {category,usLocation,prompt,answersFor} from '../extension/questions.js';

test('only direct questions use personal preferences',()=>{
 for(const [label,key] of [
  ['Will you now or in the future require visa sponsorship?','sponsorship'],
  ['Do you need employer sponsorship to work in this country?','sponsorship'],
  ['Are you currently located within the United States of America?','location'],
  ['Do you live in the U.S.?','location'],['How would you describe your gender identity?','gender'],
  ['How do you identify racially?','race'],['Sexual orientation','orientation'],
  ['Disability status','disability'],['Are you a veteran or active member of the Armed Forces?','veteran']
 ])assert.equal(category(label),key,label);
 for(const label of ['Can you work without sponsorship?', 'Are you legally authorized to work in the US?',
  'Are you a US citizen?', 'Are you outside the USA?', 'Are you located in California, US?', 'Are you located in the US or Canada?',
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
