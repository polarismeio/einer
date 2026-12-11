import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForDownload} from '../extension/local-resume.js';
function fixture(state){
 const listeners=new Set();
 const api={onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},search:async()=>state?[{id:7,state,filename:'Resume.pdf'}]:[]};
 return {api,listeners,change(next){state=next;for(const f of listeners)f({id:7,state:{current:next}});}};
}
test('download already completed before listener registration',async()=>{const f=fixture('complete');assert.equal((await waitForDownload(7,f.api)).filename,'Resume.pdf');assert.equal(f.listeners.size,0);});
test('pending download completes via event',async()=>{const f=fixture('in_progress');const p=waitForDownload(7,f.api);f.change('complete');await p;assert.equal(f.listeners.size,0);});
test('interrupted and missing downloads reject',async()=>{for(const state of ['interrupted',null]){const f=fixture(state);await assert.rejects(waitForDownload(7,f.api),/did not finish/);assert.equal(f.listeners.size,0);}});
test('timeout removes listener',async()=>{const f=fixture('in_progress');await assert.rejects(waitForDownload(7,f.api,5),/pending/);assert.equal(f.listeners.size,0);});
