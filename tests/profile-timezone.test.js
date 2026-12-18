import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {profileGeography,zoneAnswer} from '../extension/profile-timezone.js';
import {resolveField} from '../extension/form-assistant.js';

const rows=JSON.parse(readFileSync(new URL('../node_modules/city-timezones/data/cityMap.json',import.meta.url))).map(
 ({city,city_ascii,province,state_ansi,iso2,iso3,country,timezone})=>[city,city_ascii,province,state_ansi,iso2,iso3,country,timezone]);
const profileZone=profile=>profileGeography(profile,rows).zone;
test('profile city and region disambiguate locations without browser defaults',()=>{
 for(const [location,zone] of [['San Francisco Bay Area','America/Los_Angeles'],['Seattle, WA, USA','America/Los_Angeles'],
  ['San Francisco, CA','America/Los_Angeles'],['London, UK','Europe/London'],['Springfield',''],['United States',''],['','']])
  assert.equal(profileZone({location}),zone,location);
 assert.equal(profileZone({city:'Seattle',location:'United States'}),'America/Los_Angeles');
 assert.equal(profileZone({city:'Seattle',location:'France'}),'');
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

test('country uses explicit location or a unique offline match, independent of phone and timezone',()=>{
 const answer=(profile,options=[])=>resolveField({label:'Country *',type:options.length?'select':'text',options},
  {...profile,phoneCountry:'JP'},true,profileGeography(profile,rows));
 const bay={city:'San Mateo',location:'San Francisco Bay Area'};
 assert.deepEqual(answer(bay),['United States']);
 assert.deepEqual(answer(bay,['Canada','United States of America']),['United States of America']);
 assert.deepEqual(answer({location:'California'}),['United States']);
 assert.deepEqual(answer({city:'Seattle',location:'WA'}),['United States']);
 assert.deepEqual(answer({location:'London, UK'}),['United Kingdom']);
 assert.deepEqual(answer({location:'Toronto, Canada'}),['Canada']);
 assert.equal(answer({city:'San Francisco'}),null);
 assert.equal(answer({}),null);
});

test('work location timezone wording is answered locally and schedule questions stay separate',()=>{
 const profile={location:'San Francisco Bay Area',city:'San Mateo'};
 const geo=profileGeography(profile,rows);
 for(const label of ['Which time zone do you work from?', 'What is your current timezone?', 'What time zone are you based in?', 'Time zone']){
  assert.match(resolveField({label,type:'text',options:[]},profile,true,geo)[0],/^GMT-[78]$/);
 }
 assert.deepEqual(resolveField({label:'Which time zone do you work from?',type:'select',options:['America/Los_Angeles','Asia/Tokyo']},profile,false,geo),['America/Los_Angeles']);
 assert.equal(resolveField({label:'Which time zone do you work from?',type:'text',options:[]},{},true),null);
});

test('resolve city and country codes from a résumé region for Lever',()=>{
 for(const profile of [{location:'Hanoi Capital Region'},{city:'Hanoi',location:'Hanoi, Vietnam'}]){
  assert.deepEqual(profileGeography(profile,rows).countryCodes,['VN','VNM']);
 }
});
