import test from 'node:test';
import assert from 'node:assert/strict';
import {resolveField} from '../extension/form-assistant.js';

const profile={name:'Jane Test',location:'Seattle, WA, United States',linkedinUrl:'https://www.linkedin.com/in/test',
 applicationAnswers:{sponsorship:'No',workAuthorization:'Yes',compensation:'135000',contactMethod:'Email',relocation:'No',drugTest:'Yes'}};
const answer=(label,options=[])=>resolveField({label:label+'*Required',type:options.length?'select':'text',
 options,section:'',placeholder:'',help:''},profile,true);

test('custom screening uses saved choices and matches exact menu items',()=>{
 for(const [label,value] of [
  ['Would you require visa sponsorship?','No'],['Preferred Contact Method','Email'],
  ['Are you willing to relocate?','No'],['Are you legally authorized to work in the United States without sponsorship?','Yes'],
  ['Are you willing to take a drug test if the position requires?','Yes'],['When can you start?','2 weeks'],['Currency','USD']
 ])assert.deepEqual(answer(label,['Other',value]),[value]);
 assert.deepEqual(answer('What is your desired salary?'),['135000']);
 assert.equal(answer('Preferred Contact Method',['Phone','SMS']),null);
});

test('accessible required markers preserve applicant identity and privacy choices',()=>{
 assert.deepEqual(answer('First name'),['Jane']);
 assert.deepEqual(answer('Where are you based? (Country/City)'),[profile.location]);
 assert.deepEqual(answer('Please share a link to your Github, Portfolio, LinkedIn or similar'),[profile.linkedinUrl]);
 assert.equal(answer('I agree to the privacy policy'),null);
});

test('only standalone application privacy checkboxes are selected',()=>{
 const checkbox=(label,help='',options=[label])=>resolveField({label,help,section:'',type:'checkbox',options},profile,true);
 for(const label of ['I agree to the privacy policy','I accept the candidate privacy notice.',
  'I agree that Example Co. stores my application for its hiring in the way that the privacy notice describes.']){
  assert.deepEqual(checkbox(label),[label]);
  assert.equal(checkbox(label,'Receive future job alerts'),null);
  assert.equal(checkbox(label,'',[label,'Subscribe']),null);
 }
 for(const label of ['I agree to the privacy policy and terms','I agree to marketing under the privacy policy',
  'I do not accept the privacy notice','I certify that I have read the privacy policy'])assert.equal(checkbox(label),null);
});

test('LinkedIn profile URL variants resolve locally from the applicant profile',()=>{
 for(const label of ['LinkedIn Profile URL','LinkedIn','LinkedIn URL','Your LinkedIn profile link','LinkedIn profile (optional)']){
  assert.deepEqual(answer(label),[profile.linkedinUrl]);
 }
 const field={label:'LinkedIn Profile URL *',type:'url',options:[]};
 assert.deepEqual(resolveField(field,profile,true),[profile.linkedinUrl]);
 assert.equal(resolveField(field,{},true),null);
 assert.equal(resolveField({...field,section:'Reference contact'},profile,true),null);
 assert.equal(resolveField({...field,label:'Recruiter LinkedIn URL'},profile,true),null);
});
