import test from 'node:test';
import assert from 'node:assert/strict';
import {openAshbyApplication} from '../extension/ashby-navigation.js';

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
 await assert.rejects(openAshbyApplication(request),/another job/);
 assert.equal(current(),url);
});
test('rejects an external link before opening it',async t=>{
 const current=mockTab(t,destination.replace('jobs.ashbyhq.com','example.org'));
 await assert.rejects(openAshbyApplication(request),/another job/);
 assert.equal(current(),url);
});
test('requires matching employer after navigation',async t=>{
 mockTab(t,destination,{company:'Different employer'});
 await assert.rejects(openAshbyApplication(request),/different posting/);
});
test('requires matching role after navigation',async t=>{
 mockTab(t,destination,{title:'Other role'});
 await assert.rejects(openAshbyApplication(request),/different posting/);
});
