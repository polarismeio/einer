import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readView,saveView} from '../extension/popup-view.js';
test('view preferences survive storage round-trip and reject corrupt state',()=>{
 let value=null;const storage={getItem:()=>value,setItem:(_,next)=>{value=next}};
 assert.equal(readView(storage).tab,null);
 saveView({tab:'profile',expanded:['james'],scroll:{profile:80}},storage);
 assert.equal(readView(storage).tab,'profile');assert.deepEqual(readView(storage).expanded,['james']);assert.equal(readView(storage).scroll.profile,80);
 value='{';assert.equal(readView(storage).tab,null);
 value=JSON.stringify({tab:'invalid',expanded:[{},'james'],scroll:{profile:-10,application:2e8}});
 assert.equal(readView(storage).tab,null);assert.equal(readView(storage).scroll.profile,0);assert.equal(readView(storage).scroll.application,1e6);assert.deepEqual(readView(storage).expanded,['james']);
});
