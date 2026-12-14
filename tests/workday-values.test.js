import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDate,formerEmployee,requiredAgreement,locationCountry,standardAnswer} from '../extension/workday-values.js';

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
 assert.equal(formerEmployee('Have you previously worked for Dentsu?',{},['Dentsu']),null);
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
