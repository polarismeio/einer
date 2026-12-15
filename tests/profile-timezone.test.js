import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileZone,zoneAnswer} from '../extension/profile-timezone.js';
import {resolveField} from '../extension/form-assistant.js';

const rows=JSON.parse(readFileSync(new URL('../node_modules/city-timezones/data/cityMap.json',import.meta.url))).map(
 ({city,city_ascii,province,state_ansi,iso2,iso3,country,timezone})=>[city,city_ascii,province,state_ansi,iso2,iso3,country,timezone]);
test('profile city and region disambiguate locations without browser defaults',()=>{
 for(const [location,zone] of [['San Francisco Bay Area','America/Los_Angeles'],['Seattle, WA, USA','America/Los_Angeles'],
  ['San Francisco, CA','America/Los_Angeles'],['London, UK','Europe/London'],['Springfield',''],['United States',''],['','']])
  assert.equal(profileZone({location},rows),zone,location);
 assert.equal(profileZone({city:'Seattle',location:'United States'},rows),'America/Los_Angeles');
 assert.equal(profileZone({city:'Seattle',location:'France'},rows),'');
});
test('timezone offsets use the application date and support half hours',()=>{
 const field={type:'text',options:[],placeholder:'e.g. GMT+1'};
 assert.deepEqual(zoneAnswer('America/Los_Angeles',field,new Date('2026-01-01')),['GMT-8']);
 assert.deepEqual(zoneAnswer('America/Los_Angeles',field,new Date('2026-07-01')),['GMT-7']);
 assert.deepEqual(zoneAnswer('Asia/Kolkata',field),['GMT+5:30']);
 assert.equal(zoneAnswer('',field),null);
});
test('WhatsApp uses the applicant international number only',()=>{
 const field={type:'tel',label:'WhatsApp number (with country code)',options:[]};
 const profile={phoneCountryCode:'+1',phone:'(202) 555-0123'};
 assert.deepEqual(resolveField(field,profile,true),['+12025550123']);
 assert.equal(resolveField(field,{phone:profile.phone},true),null);
 assert.equal(resolveField({...field,section:'Emergency Contact'},profile,true),null);
 assert.equal(resolveField({...field,label:'WhatsApp verification code'},profile,true),null);
});
