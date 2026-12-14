import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForDownload,workdayResumeKey} from '../extension/local-resume.js';
function fixture(state){
 const listeners=new Set();
 const api={onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},search:async()=>state?[{id:7,state,filename:'Resume.pdf'}]:[]};
 return {api,listeners,change(next){state=next;for(const f of listeners)f({id:7,state:{current:next}});}};
}
test('download already completed before listener registration',async()=>{const f=fixture('complete');assert.equal((await waitForDownload(7,f.api)).filename,'Resume.pdf');assert.equal(f.listeners.size,0);});
test('pending download completes via event',async()=>{const f=fixture('in_progress');const p=waitForDownload(7,f.api);f.change('complete');await p;assert.equal(f.listeners.size,0);});
test('interrupted and missing downloads reject',async()=>{for(const state of ['interrupted',null]){const f=fixture(state);await assert.rejects(waitForDownload(7,f.api),/did not finish/);assert.equal(f.listeners.size,0);}});
test('timeout removes listener',async()=>{const f=fixture('in_progress');await assert.rejects(waitForDownload(7,f.api,5),/pending/);assert.equal(f.listeners.size,0);});

test('Workday PDF reuse is limited to the same owner, profile, posting and template',async()=>{
 const profile={id:'one',name:'Test Candidate',phone:'123'};
 const job={url:'https://example.test/job/1',company:'Example',title:'Engineer',description:'Build apps'};
 const template={id:'base',modifiedTime:'2026-01-02'};
 const key=(owner='a@test',p={},j={},t={})=>workdayResumeKey(owner,{...profile,...p},{...job,...j},{...template,...t});
 const saved=await key();
 assert.equal(saved,await key('A@test',{},{source:'alternate'}));
 for(const other of [key('b@test'),key(undefined,{id:'two'}),key(undefined,{phone:'456'}),
  key(undefined,{},{url:'https://example.test/job/2'}),key(undefined,{},{description:'Build services'}),
  key(undefined,{},{},{id:'different'}),key(undefined,{},{},{modifiedTime:'2026-02-01'})]){
  assert.notEqual(saved,await other);
 }
});
