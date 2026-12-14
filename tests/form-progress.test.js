import test from 'node:test';
import assert from 'node:assert/strict';
import {settledForm} from '../extension/form-progress.js';

const tick=async()=>{};

test('wait for restored answers and attachments even when the loading screen repeats',async()=>{
 const ready={loading:false,fields:['Saved'],attached:true};
 const snapshots=[{loading:true},{loading:true},{fields:[]},{fields:['Saved']},ready,{...ready}];
 const result=await settledForm(async()=>snapshots.shift(),tick);
 assert.deepEqual(result,ready);
 assert.equal(snapshots.length,0);
});

test('each retry uses the current form, including cleared answers',async()=>{
 for(const value of ['Saved','']){
  const result=await settledForm(async()=>({value}),tick);
  assert.equal(result.value,value);
 }
});

test('stop before writes if the page stays busy or changes continuously',async()=>{
 let count=0;
 for(const read of [async()=>({loading:true}),async()=>({value:++count})]){
  await assert.rejects(settledForm(read,tick),/still changing/);
 }
});
