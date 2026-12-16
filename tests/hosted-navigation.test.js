import test from 'node:test';
import assert from 'node:assert/strict';
import {ashbyEmbed,openHostedApplication} from '../extension/hosted-navigation.js';

const url='https://jobs.ashbyhq.com/example/role?utm_source=test';
const destination='https://jobs.ashbyhq.com/example/role/application?utm_source=test';
const request={url,tabId:1,documentId:'overview',documentKey:'key'};

function mockTab(t,link,changes={}){
 let current=url;
 const job={title:'Engineer',company:'Example'};
 const original=globalThis.chrome;
 t.after(()=>{globalThis.chrome=original;});
 globalThis.chrome={
  tabs:{
   get:async()=>({url:current,status:'complete',active:true}),
   update:async(id,tab)=>{current=tab.url;}
  },
  scripting:{executeScript:async({files})=>{
   if(files)return [];
   if(current===url)return [{result:{...job,url,key:'key',link}}];
   return [{documentId:'application',result:{...job,...changes,scan:{url:current}}}];
  }}
 };
 return ()=>current;
}

test('rejects a different job link before opening it',async t=>{
 const current=mockTab(t,destination.replace('/role/','/other/'));
 await assert.rejects(openHostedApplication(request),/another job/);
 assert.equal(current(),url);
});
test('rejects an external link before opening it',async t=>{
 const current=mockTab(t,destination.replace('jobs.ashbyhq.com','example.org'));
 await assert.rejects(openHostedApplication(request),/another job/);
 assert.equal(current(),url);
});
test('requires matching employer after navigation',async t=>{
 mockTab(t,destination,{company:'Different employer'});
 await assert.rejects(openHostedApplication(request),/different posting/);
});
test('requires matching role after navigation',async t=>{
 mockTab(t,destination,{title:'Other role'});
 await assert.rejects(openHostedApplication(request),/different posting/);
});

test('Workable refuses an application link for another job',async t=>{
 const overview='https://apply.workable.com/example/j/one/';
 const current=mockTab(t,'https://apply.workable.com/example/j/two/apply/');
 const execute=chrome.scripting.executeScript;
 chrome.scripting.executeScript=async args=>(await execute(args)).map(item=>({...item,result:{...item.result,url:overview}}));
 await assert.rejects(openHostedApplication({...request,url:overview}),/another job/);
 assert.equal(current(),url);
});

test('matches one embedded Ashby posting and rejects conflicting job IDs or origins',()=>{
 const parent='https://example.test/careers/?ashby_jid=role#jobs';
 const child=url+'&embed=js';
 assert.equal(ashbyEmbed(parent,['https://analytics.example.test/',child]),child);
 assert.equal(ashbyEmbed(parent,[child,child]),'');
 assert.equal(ashbyEmbed(parent,[child.replace('/role','/another')]),'');
 assert.equal(ashbyEmbed(parent,[child.replace('ashbyhq.com','ashbyhq.com.example.test')]),'');
 assert.equal(ashbyEmbed(parent,['https://jobs.ashbyhq.com/example/']),'');
});
