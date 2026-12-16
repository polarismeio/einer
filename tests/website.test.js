import test from 'node:test';
import assert from 'node:assert/strict';
import {buildValues,fieldValue} from '../extension/field-values.js';
import {resolveField} from '../extension/form-assistant.js';

const profile={linkedinUrl:'https://www.linkedin.com/in/test'};
const site={label:'Website',type:'text',options:[],help:'LinkedIn, Github, personal website, etc.',section:'',kind:'website',automatic:true,educationIndex:0};
const linked={label:'LinkedIn Profile URL',occupied:true};

test('Website uses the same profile link in the side panel, hosted fill and custom retry',()=>{
 for(const [person,fields,expected] of [
  [profile,[site],profile.linkedinUrl],
  [profile,[site,linked],''],
  [profile,[site,{...linked,occupied:false}],''],
  [{...profile,website:'https://example.org'},[site],'https://example.org'],
  [{},[site],'']
 ]){
  assert.equal(fieldValue(person,site,fields).value,expected);
  assert.equal(buildValues(person,fields)['website:0'].value,expected);
  assert.deepEqual(resolveField(site,person,true,{},fields),expected?[expected]:null);
 }
});
test('LinkedIn is not a fallback for a portfolio, company or employer website',()=>{
 for(const label of ['Portfolio','Company Website','Employer Website']){
  const field={...site,label};
  assert.equal(fieldValue(profile,field,[field]).value,'');
  assert.notDeepEqual(resolveField(field,profile,true),[profile.linkedinUrl]);
 }
});
