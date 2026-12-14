import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDate,formerEmployee,privacyConsent,locationCountry,standardAnswer} from '../extension/workday-values.js';

test('dates keep only what the profile states',()=>{
 assert.deepEqual(parseDate('March 2022'),{month:'03',year:'2022'});
 assert.deepEqual(parseDate('2019-1'),{month:'01',year:'2019'});
 assert.deepEqual(parseDate('2021'),{year:'2021'});
 for(const value of ['Present','13/2020','soon',''])assert.equal(parseDate(value),null);
});
test('only a privacy notice is accepted, never a bundled agreement',()=>{
 assert(privacyConsent('I have read the Privacy Notice'));
 assert(privacyConsent('Yes, I acknowledge the Privacy Policy'));
 assert(!privacyConsent('I have read the Privacy Notice and agree to marketing emails'));
 assert(!privacyConsent('Yes, I have read and consent to the terms and conditions'));
 assert(!privacyConsent('I agree to the terms and the Privacy Policy'));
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
 assert.equal(standardAnswer(field('How Did You Hear About Us?'),{name:'A B'}),null);
 assert.equal(locationCountry('Remote'),'');
 assert.equal(locationCountry('Austin, TX, United States'),'United States');
});
