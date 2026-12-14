import test from 'node:test';
import assert from 'node:assert/strict';
import {screeningFallback,screeningKey} from '../extension/workday-screening.js';
import {standardAnswer} from '../extension/workday-values.js';

test('screening preferences work across employers and preserve explicit blank choices',()=>{
 const answer=(label,applicationAnswers={},type='dropdown')=>standardAnswer({label,type},{applicationAnswers});
 assert.equal(answer('Are you willing to relocate?').value,'No');
 assert.equal(answer('Would you be open to relocation?',{relocation:'Yes'}).value,'Yes');
 assert.equal(answer('Do you have any relatives currently working for Acme?'),null);
 assert.equal(answer('Do you have any relatives currently working for Acme?',{relatives:'No'}).value,'No');
 assert.equal(answer('Preferred Contact Method').value,'Email');
 assert.equal(answer('Are you willing to take a drug test if required?').value,'Yes');
 assert.equal(answer('Are you currently 18 years of age or older?').value,'Yes');
 assert.equal(answer('Are you currently eligible to work in the United States and authorized to work for Another Employer?',{workAuthorization:'No'}).value,'No');
 assert.equal(answer('Desired Total Annual Compensation',{compensation:'$123,000'},'text').value,'123000');
 assert.equal(answer('Are you willing to relocate?',{relocation:''}),null);
 assert.deepEqual(answer('Receive SMS updates on my application',{},'checkbox'),{check:true});
 assert.equal(screeningKey('Receive SMS marketing messages and interview updates'),'');
 assert.equal(screeningKey('Are you unwilling to take a drug test?'),'');
});

test('Workday model fallback accepts only compatible answers and screens personal data',async()=>{
 const fields=['Would moving be possible?', 'What channel should we use to contact you?', 'Do you meet the education requirements?', 'Enter verification code', 'Do you meet the experience requirement?'].map((label,id)=>({id,label,choiceControl:true}));
 const profile={id:'p',applicationAnswers:{relocation:'No',contactMethod:'Phone',disability:'No',gender:'Man',compensation:'145000'}};
 const result=await screeningFallback(fields,profile,{description:'Requirement'},async(path,data)=>{
  assert.equal(path,'/applications/workday-screening');
  assert.equal(data.answers.relocation,'No');
  assert.equal(data.labels.length,4);
  assert.equal(data.answers.disability,undefined);
  assert.equal(data.answers.gender,undefined);
  return {keys:['relocation','contactMethod','educationRequirement','relocation']};
 });
 assert.deepEqual(result.map(a=>a.instruction.value),['No','Phone','Yes']);
 assert.deepEqual(await screeningFallback(fields,profile,{},async()=>{throw Error('offline')}),[]);
});
