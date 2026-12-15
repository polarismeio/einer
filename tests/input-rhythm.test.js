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
test('key timings are bounded and variable; the wheel reports whole 100 px notches',()=>{
 const rhythm=new InputRhythm(seeded(123)),holds=new Set();
 for(let i=0;i<1000;i++){const t=rhythm.keyTiming();assert(t.hold>=45&&t.hold<=250);assert(t.interval>=40&&t.interval<=1400);holds.add(Math.round(t.hold));}
 assert(holds.size>30);
 assert.equal(rhythm.wheel(0.5).length,0);assert.equal(rhythm.wheel(0).length,0);
 for(const delta of [-480,-120,40,360,480]){const ticks=rhythm.wheel(delta);assert.equal(ticks.length,Math.max(1,Math.round(Math.abs(delta)/100)));assert(ticks.every(t=>t.delta===Math.sign(delta)*100&&t.gap>0));}
});
test('paths and aim points are whole pixels; a report at an unchanged pixel is rare but happens',()=>{
 let repeats=0,reports=0;
 for(let seed=1;seed<=200;seed++){
  const r=new InputRhythm(seeded(seed)),aim=r.aim({x:400.5,y:300.5,width:60,height:30});
  assert(Number.isInteger(aim.x)&&Number.isInteger(aim.y));
  const points=r.path({x:20,y:30},{x:300+seed,y:200},30,{width:1000,height:800});
  assert(points.every(p=>Number.isInteger(p.x)&&Number.isInteger(p.y)));
  assert(points.every((p,i)=>!i||p.at>points[i-1].at));
  points.forEach((p,i)=>{if(i){reports++;if(p.x===points[i-1].x&&p.y===points[i-1].y)repeats++;}});
 }
 assert(repeats/reports>0.007&&repeats/reports<0.08,'repeat share '+repeats/reports);
});
test('a typed stretch overlaps neighbouring keys, never one key with itself, and wraps capitals in Shift',()=>{
 let overlaps=0,gaps=[];
 for(let seed=1;seed<=100;seed++){
  const r=new InputRhythm(seeded(seed)),events=r.keySchedule('Hello World, Jo@example.com');
  assert(events.every((e,i)=>!i||e.at>=events[i-1].at));
  const open=new Map(),shifts=[];let shift=false,typed='';
  for(const e of events){
   if(e.down){
    assert(!open.has(e.params.code||e.params.key),'the same key went down twice');open.set(e.params.code||e.params.key,e.at);
    if(e.params.key==='Shift')shift=true;
    else{assert.equal(e.params.modifiers===8,shift&&true);if(e.params.text)typed+=e.params.text;if(open.size>1&&!shift)overlaps++;}
   }else{assert(open.delete(e.params.code||e.params.key));if(e.params.key==='Shift')shift=false;}
  }
  assert.equal(open.size,0);assert.equal(typed,'Hello World, Jo@example.com');
  const downs=events.filter(e=>e.down&&e.character);downs.forEach((e,i)=>{if(i)gaps.push(e.at-downs[i-1].at);});
 }
 assert(overlaps>20,'rollover never happened: '+overlaps);
 gaps.sort((a,b)=>a-b);const median=gaps[gaps.length>>1];assert(median>70&&median<220,'median gap '+median);
});
test('slips are erased and the typed text ends exact; short text and no-slip requests never slip',()=>{
 let slipped=0;
 for(let seed=1;seed<=300;seed++){
  const r=new InputRhythm(seeded(seed)),text='Senior software engineer';let typed='';
  const events=r.keySchedule(text,true);
  for(const e of events)if(e.down){if(e.params.key==='Backspace'){typed=typed.slice(0,-1);slipped++;}else if(e.params.text)typed+=e.params.text;}
  assert.equal(typed,text);
  assert.equal(new InputRhythm(seeded(seed)).keySchedule(text).filter(e=>e.params.key==='Backspace').length,0);
  assert.equal(new InputRhythm(seeded(seed)).keySchedule('abc',true).filter(e=>e.params.key==='Backspace').length,0);
 }
 assert(slipped>40&&slipped<300,'slips '+slipped);
});
test('alternating hands is quicker than the same finger, and distant keys take longer',()=>{
 const r=new InputRhythm(seeded(7));
  assert(r.digraph('f','j')<r.digraph('f','g'));assert(r.digraph('f','r')>r.digraph('f','j'));
 assert(r.digraph('f','v')>r.digraph('f','j'));assert.equal(r.digraph('f',' '),1);assert.equal(r.digraph('Backspace','a'),1);
});

test('letter and punctuation keys carry the expected Shift and physical-key descriptors',()=>{
 assert.equal(keyDescriptor('A').code,'KeyA');assert.equal(keyDescriptor('A').shift,true);assert.equal(keyDescriptor('a').shift,false);
 assert.equal(keyDescriptor('@').code,'Digit2');assert.equal(keyDescriptor('@').base,'2');assert.equal(keyDescriptor('@').shift,true);
 assert.equal(keyDescriptor('_').code,'Minus');assert.equal(keyDescriptor(' ').code,'Space');assert.equal(keyDescriptor('é').key,'é');
});
