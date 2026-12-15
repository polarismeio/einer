// Drives the shipped background input code (extension/browser-input.js) through a real Chromium page and
// measures what the page receives against human ranges. The ranges are the human calibration of the local
// Bot Virus study (24 sessions); they are a reference, not a detector score.
const playwright=await import(process.env.EINER_PLAYWRIGHT_MODULE||'playwright'),chromium=playwright.chromium||playwright.default.chromium;
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {webcrypto} from 'node:crypto';
import {InputRhythm,keyDescriptor} from '../extension/input-rhythm.js';
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--no-sandbox']});
const page=await browser.newPage({viewport:{width:1440,height:860}});
await page.setContent(`<style>body{margin:0}input{position:absolute;width:300px;height:32px;font:16px sans-serif}button{position:absolute;width:90px;height:34px}</style>
<input id=a style="left:40px;top:40px"><input id=b style="left:1090px;top:120px"><input id=c style="left:60px;top:780px"><button id=d style="left:1300px;top:790px">Next</button>
<script>
window.log={moves:[],downs:[],ups:[],keys:[],keyups:[],coalesced:[],wheels:[]};
const t=()=>performance.now();
document.addEventListener('pointermove',e=>{if(e.isTrusted){log.moves.push({t:e.timeStamp,x:e.clientX,y:e.clientY,b:e.buttons});log.coalesced.push(e.getCoalescedEvents().length)}},true);
document.addEventListener('mousedown',e=>{if(e.isTrusted)log.downs.push({t:e.timeStamp,x:e.clientX,y:e.clientY})},true);
document.addEventListener('mouseup',e=>{if(e.isTrusted)log.ups.push({t:e.timeStamp,x:e.clientX,y:e.clientY})},true);
document.addEventListener('keydown',e=>{if(e.isTrusted&&!e.repeat)log.keys.push({t:e.timeStamp,code:e.code,key:e.key})},true);
document.addEventListener('keyup',e=>{if(e.isTrusted)log.keyups.push({t:e.timeStamp,code:e.code})},true);
document.addEventListener('wheel',e=>{if(e.isTrusted)log.wheels.push(e.deltaY)},true);
</script>`);
const cdp=await page.context().newCDPSession(page);
let listener;const tab={id:1,active:true,url:'https://example.wd3.myworkdayjobs.com/en-US/x/login'},events=()=>({addListener(){}});
const chrome={runtime:{getURL:p=>'chrome-extension://t/'+p,onMessage:{addListener:fn=>{listener=fn}}},tabs:{get:async()=>tab,onRemoved:events(),onUpdated:events(),onActivated:events()},
 scripting:{executeScript:async()=>[{documentId:'doc',result:tab.url}]},debugger:{attach:async()=>{},detach:async()=>{},sendCommand:(_,method,params)=>cdp.send(method,params),onDetach:events()}};
const source=(await readFile(new URL('../extension/browser-input.js',import.meta.url),'utf8')).replace("import {requireAccess} from './backend.js';",'const requireAccess=async()=>{};').replace("import {InputRhythm,keyDescriptor} from './input-rhythm.js';",'').replace('export function','function').replace(/^export \{.*\};$/gm,'')+';globalThis.api={startWorkday};';
const context={InputRhythm,keyDescriptor,performance,chrome,URL,crypto:webcrypto,setTimeout,clearTimeout};vm.runInNewContext(source,context);
const {token}=await context.api.startWorkday(1);
const view={width:1440,height:860},send=message=>new Promise(resolve=>listener({type:'einer-input',token,...message},{url:tab.url,tab:{id:1},frameId:0,documentId:'doc'},resolve)).then(r=>{if(!r.ok)throw Error(r.error);return r});
const centre=async id=>page.evaluate(id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2,width:r.width,height:r.height}},id);
const rounds=Number(process.env.EINER_PROFILE_ROUNDS||3);
for(let round=0;round<rounds;round++)for(const [id,text] of [['a','Senior Software Engineer'],['b','jane.doe@example.com'],['c','Barcelona, Spain']]){
 const box=await centre(id),aim=await send({action:'aim',...box}),target={x:aim.x,y:aim.y,width:Math.min(box.width,box.height),viewport:view,obstacles:[]};
 await send({action:'move',...target});await send({action:'click',...target});
 await page.evaluate(id=>{document.getElementById(id).value=''},id);
 await send({action:'type',text:text.slice(0,12),slips:true});await send({action:'type',text:text.slice(12),slips:true});
 const value=await page.evaluate(id=>document.getElementById(id).value,id);
 if(value!==text)throw Error(`typed ${JSON.stringify(value)} instead of ${JSON.stringify(text)}`);
}
const log=await page.evaluate(()=>window.log);await send({action:'wheel',x:640,y:400,deltaY:300,viewport:view});
const stats=a=>{const m=a.reduce((s,v)=>s+v,0)/a.length,sd=Math.sqrt(a.reduce((s,v)=>s+(v-m)**2,0)/a.length);return {mean:m,sd,cv:sd/m,median:[...a].sort((x,y)=>x-y)[a.length>>1]}};
const holds=[],gaps=[];const up=new Map();for(const k of log.keyups)up.set(k.code,[...(up.get(k.code)||[]),k.t]);
const used=new Map();log.keys.forEach((k,i)=>{const list=up.get(k.code)||[],n=used.get(k.code)||0;used.set(k.code,n+1);const u=list.find(t=>t>k.t);if(u&&!/Shift/.test(k.code))holds.push(u-k.t);});
const letters=log.keys.filter(k=>!/Shift|Backspace/.test(k.code));letters.forEach((k,i)=>{if(i){const g=k.t-letters[i-1].t;if(g<1500)gaps.push(g)}});
const speeds=[],turns=[];let heading=null,path=0;for(let i=1;i<log.moves.length;i++){const a=log.moves[i-1],b=log.moves[i],dt=b.t-a.t,d=Math.hypot(b.x-a.x,b.y-a.y);path+=d;if(dt<=0||dt>100){heading=null;continue}speeds.push(d/dt*1000);if(d>=2){const h=Math.atan2(b.y-a.y,b.x-a.x);if(heading!==null)turns.push(((h-heading+Math.PI)%(2*Math.PI)-Math.PI)*180/Math.PI);heading=h}}
const repeats=log.moves.filter((m,i)=>i&&m.x===log.moves[i-1].x&&m.y===log.moves[i-1].y).length/log.moves.length;
const pressed=log.downs.map((d,i)=>{const u=log.ups[i];return u?log.moves.some(m=>m.t>d.t&&m.t<u.t&&(m.x!==d.x||m.y!==d.y)):false});
const dwell=log.downs.map((d,i)=>log.ups[i]?log.ups[i].t-d.t:null).filter(Boolean);
const overlaps=letters.filter((k,i)=>i&&log.keyups.every(u=>u.code!==letters[i-1].code||u.t>=k.t||u.t<letters[i-1].t)===false).length;
const rows=[
 ['key hold median ms',stats(holds).median,[62,156]],['key hold CV',stats(holds).cv,[0.156,Infinity]],
 ['inter-key median ms',stats(gaps).median,[56,187]],['inter-key CV',stats(gaps).cv,[0.595,Infinity]],
 ['typing chars/s',1000/stats(gaps).mean,[0,19.1]],['click dwell median ms',stats(dwell).median,[45,157]],['click dwell CV',stats(dwell).cv,[0.066,Infinity]],
 ['presses with pointer motion',pressed.filter(Boolean).length/pressed.length,[0.54,1]],['reports at unchanged pixel',repeats,[0.007,0.08]],
 ['mean speed px/s',stats(speeds).mean,[700.58,2192.66]],['speed sd px/s',stats(speeds).sd,[1172.94,3766.33]],['px per event',path/log.moves.length,[11.29,35.12]],['turn sd deg',stats(turns).sd,[8.97,36.62]],
 ['rollover key pairs',overlaps,[1,Infinity]],['wheel notches',log.wheels.length,[0,Infinity]]];
for(const [name,value,[low,high]] of rows)console.log((value>=low&&value<=high?'in range ':'OUT       ')+name.padEnd(30)+Number(value).toFixed(3)+'   human '+low+'..'+high);
console.log('pointer events',log.moves.length,'coalesced median',[...log.coalesced].sort((a,b)=>a-b)[log.coalesced.length>>1],'keys',log.keys.length);
await context.api.startWorkday&&listener({type:'einer-input-stop',token},{url:tab.url,tab:{id:1},frameId:0,documentId:'doc'},()=>{});
await browser.close();
