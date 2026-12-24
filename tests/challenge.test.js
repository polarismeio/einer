import test from 'node:test';
import assert from 'node:assert/strict';
import {humanCheck} from '../extension/challenge.js';

const page=(title,text,widget=false)=>({title,body:{innerText:text},querySelector:()=>widget?{}:null});

test('recognises the Cloudflare verification screens',()=>{
 assert.equal(humanCheck(page('Just a moment...','careers.example.com Verify you are human by completing the action below. careers.example.com needs to review the security of your connection before proceeding.',true)),'check');
 assert.equal(humanCheck(page('Just a moment...','Checking if the site connection is secure')),'check');
 assert.equal(humanCheck(page('careers','Performing security verification')),'check');
 assert.equal(humanCheck(page('Workday','',true)),'check');
});

test('a blocked request is reported separately, since waiting cannot fix it',()=>{
 assert.equal(humanCheck(page('Attention Required! | Cloudflare','Sorry, you have been blocked. Cloudflare Ray ID: 1')),'blocked');
 assert.equal(humanCheck(page('Access denied','Error code 1020 Access denied. Cloudflare')),'blocked');
});

test('normal Workday pages are never treated as a check',()=>{
 const form='Apply Manually Autofill with Resume Use My Last Application '.repeat(30);
 assert.equal(humanCheck(page('Software Developer',form)),'');
 assert.equal(humanCheck(page('Software Developer',form,true)),'');
 assert.equal(humanCheck(page('Create Account','Email Address Password Verify New Password I agree to the privacy notice')),'');
 assert.equal(humanCheck(page('My Information','Please verify you are human '+form)),'');
 assert.equal(humanCheck({title:'',body:null,querySelector:()=>null}),'');
});
