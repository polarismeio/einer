import {test} from 'node:test';
import assert from 'node:assert/strict';
import {InputRhythm,keyDescriptor} from '../extension/input-rhythm.js';
function seeded(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};}
test('variable paths stay in the viewport and finish exactly on target, including narrow edge targets',()=>{
 for(let seed=1;seed<=250;seed++){
  const r=new InputRhythm(seeded(seed)),start={x:2,y:2},end={x:798,y:598};
  const points=r.path(start,end,seed%2?8:100,{width:800,height:600});
  assert(points.length>2);assert.equal(points.at(-1).x,end.x);assert.equal(points.at(-1).y,end.y);
  assert(points.every((p,i)=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&p.x>=0&&p.y>=0&&p.x<800&&p.y<600&&(!i||p.at>points[i-1].at)));
  for(const size of [2,4,10,100]){const aim=r.aim({x:400,y:300,width:size,height:size});assert(Math.abs(aim.x-400)<size/2&&Math.abs(aim.y-300)<size/2);}
 }
});
test('distance and target width change movement duration; trajectories are not straight constant-speed lines',()=>{
 const make=()=>new InputRhythm(seeded(42));
 const start={x:100,y:100};
 const near=make().path(start,{x:200,y:100},30),far=make().path(start,{x:800,y:100},30),wide=make().path(start,{x:800,y:100},200);
 assert(far.at(-1).at>near.at(-1).at);assert(far.at(-1).at>wide.at(-1).at);
 assert(far.some(p=>Math.abs(p.y-100)>1));
});
test('key timings are bounded and variable; wheel bursts sum to the requested distance',()=>{
 const rhythm=new InputRhythm(seeded(123)),holds=new Set();
 for(let i=0;i<1000;i++){const t=rhythm.keyTiming();assert(t.hold>=45&&t.hold<=250);assert(t.interval>=40&&t.interval<=1400);holds.add(Math.round(t.hold));}
 assert(holds.size>30);
 for(const delta of [-480,-0.5,0,0.5,360,480]){const ticks=rhythm.wheel(delta);assert(Math.abs(ticks.reduce((sum,t)=>sum+t.delta,0)-delta)<0.01);assert(ticks.every(t=>Math.sign(t.delta)===Math.sign(delta)&&Math.abs(t.delta)<=140&&t.gap>0));}
});

test('letter and punctuation keys carry the expected Shift and physical-key descriptors',()=>{
 assert.equal(keyDescriptor('A').code,'KeyA');assert.equal(keyDescriptor('A').shift,true);assert.equal(keyDescriptor('a').shift,false);
 assert.equal(keyDescriptor('@').code,'Digit2');assert.equal(keyDescriptor('@').base,'2');assert.equal(keyDescriptor('@').shift,true);
 assert.equal(keyDescriptor('_').code,'Minus');assert.equal(keyDescriptor(' ').code,'Space');assert.equal(keyDescriptor('é').key,'é');
});
