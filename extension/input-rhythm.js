// Adapted from the local Bot Virus Rhythm/desktop input model. Timings are ms.
// Randomness is injectable for repeatable geometry and timing tests.
const clamp=(value,low,high)=>Math.min(high,Math.max(low,value));
function erf(x){const sign=x<0?-1:1,t=1/(1+0.3275911*Math.abs(x));return sign*(1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x));}
export class InputRhythm {
 constructor(random=Math.random){this.random=random;this.tempo=this.uniform(0.85,1.2);}
 uniform(low,high){return low+(high-low)*this.random();}
 normal(){return Math.sqrt(-2*Math.log(Math.max(Number.EPSILON,this.random())))*Math.cos(2*Math.PI*this.random());}
 delay(base){this.tempo=clamp(this.tempo+this.uniform(-0.025,0.025),0.7,1.4);return base*this.tempo*this.uniform(0.85,1.15);}
 lognormal(median,sigma,low,high){return clamp(median*Math.exp(sigma*this.normal())*this.tempo,low,high);}
 keyTiming(){return {hold:this.lognormal(105,0.3,45,250),interval:this.lognormal(115,0.45,40,600)+(this.random()<0.07?this.uniform(250,800):0),shiftLead:this.lognormal(90,0.35,40,250),shiftTail:this.uniform(20,90)};}
 aim({x,y,width,height}){
  const sx=Math.max(0,(width-1)/2-4),sy=Math.max(0,(height-1)/2-4);
  // A pointer reports whole pixels.
  return {x:Math.round(x+clamp(this.normal()*width/10,-sx,sx)),y:Math.round(y+clamp(this.normal()*height/10,-sy,sy))};
 }
 path(start,end,width=30,bounds={width:20000,height:20000},obstacles=[]) {
  const dx=end.x-start.x,dy=end.y-start.y,distance=Math.hypot(dx,dy);
  if(distance<0.5)return [];
  const duration=clamp(this.delay(90+105*Math.log2(1+distance/Math.max(8,width))),50,1800);
  const count=Math.max(2,Math.ceil(duration/8));
  const mode=this.uniform(0.12,0.28),sigma=this.uniform(0.45,0.75),mu=Math.log(mode)+sigma*sigma;
  const cdf=u=>u<=0?0:0.5*(1+erf((Math.log(u)-mu)/(sigma*Math.SQRT2))),total=cdf(1);
  let bend=(this.random()<0.5?-1:1)*this.uniform(0.08,0.18)*distance;
  let wave=(this.random()<0.5?-1:1)*this.uniform(0.02,0.06)*distance;
  const nx=-dy/distance,ny=dx/distance;
  const sweeps=(b,w)=>{
   for(let i=1;i<64;i++){
    const u=i/64,arc=Math.sin(Math.PI*u)*b+Math.sin(2*Math.PI*u)*w;
    const x=start.x+dx*u+nx*arc,y=start.y+dy*u+ny*arc;
    if(x<0||y<0||x>bounds.width-1||y>bounds.height-1||obstacles.some(r=>x>=r.left-3&&x<=r.right+3&&y>=r.top-3&&y<=r.bottom+3))return true;
   }return false;
  };
  for(const scale of [1,-1,0.5,-0.5,0.25,-0.25,0])if(!sweeps(bend*scale,wave*Math.abs(scale))){bend*=scale;wave*=Math.abs(scale);break;}
  let jitter=0;const points=[];let last=null,at=0;
  for(let i=1;i<=count;i++) {
   const t=i/count,u=clamp(cdf(t)/total,0,1),fade=Math.sin(Math.PI*u);
   jitter=0.93*jitter+this.normal()*0.4;
   const arc=fade*bend+Math.sin(2*Math.PI*u)*wave+fade*fade*jitter;
   const x=Math.round(clamp(start.x+dx*u+nx*arc,0,bounds.width-1)),y=Math.round(clamp(start.y+dy*u+ny*arc,0,bounds.height-1));
   // A mouse reports changed positions; a report at an unchanged pixel is rare.
   if(last&&x===last.x&&y===last.y&&this.random()>=0.11)continue;
   // Reports arrive in the 8 ms polling slots, a little after the slot starts.
   at=Math.max(at+1,duration*t+this.uniform(0,1.9));
   last={x,y,at};points.push(last);
  }
  const final={x:Math.round(end.x),y:Math.round(end.y),at:Math.max(at+1,duration)};
  if(points.length&&points.at(-1).x===final.x&&points.at(-1).y===final.y)points[points.length-1]=final;else points.push(final);
  return points;
 }
 wheel(delta){
  // A wheel mouse reports whole notches of 100 px.
  const notches=Math.abs(delta)<1?0:Math.max(1,Math.round(Math.abs(delta)/100)),ticks=[];
  for(let i=0;i<notches;i++)ticks.push({delta:Math.sign(delta)*100,gap:this.delay(85)});
  return ticks;
 }
 // Characters near each other on a QWERTY keyboard, for a slip that is noticed and erased.
 keystrokes(text,slips=false) {
  const keys=[...text];
  if(!slips||keys.length<6||this.random()>=Math.min(0.45,0.025*keys.length))return keys;
  const spots=[];for(let i=2;i<keys.length-1;i++)if(NEIGHBOURS[keys[i].toLowerCase()])spots.push(i);
  if(!spots.length)return keys;
  const at=spots[Math.floor(this.random()*spots.length)],choices=NEIGHBOURS[keys[at].toLowerCase()];
  const wrong=choices[Math.floor(this.random()*choices.length)],extra=this.random()<0.3?[keys[at]]:[];
  keys.splice(at,0,wrong,...extra,'Backspace',...(extra.length?['Backspace']:[]));
  return keys;
 }
 // Gap between two key presses by hand and finger, as typists show: alternating
 // hands is quickest, one finger twice slowest, far keys take longer.
 digraph(previous,next) {
  const a=keyPlace(previous),b=keyPlace(next);
  if(!a||!b)return 1;
  const repeat=a.base===b.base,shape=repeat?1.1:a.finger===b.finger?1.3:a.finger[0]===b.finger[0]?1:0.85;
  return shape*(1+0.05*(clamp(Math.hypot(a.x-b.x,a.y-b.y),0,6)-2));
 }
 // Key events for one stretch of typing, in time order. A key goes down before
 // the previous one is up when the gap is shorter than the hold (rollover);
 // Shift comes down before a capital and up after it; a slip is erased after a pause.
 keySchedule(text,slips=false) {
  const events=[],lastUp=new Map();let at=0,previous=null,shiftUp=-Infinity,lastDown=-Infinity,id=0;
  this.keystrokes(text,slips).forEach((name,index)=>{
   const erase=name==='Backspace',descriptor=erase?{key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8,base:'',shift:false}:keyDescriptor(name);
   if(index) {
    at+=this.lognormal(115,0.45,40,600)*(erase?1:this.digraph(previous,name));
    if(this.random()<0.07)at+=this.uniform(250,800);
    if(erase&&previous!=='Backspace')at+=this.lognormal(300,0.4,120,900);
   }
   const identity=descriptor.code||name,hold=this.lognormal(105,0.3,45,250),lead=descriptor.shift?this.lognormal(90,0.35,40,250):0;
   // The same key never overlaps itself, a key waits for Shift to come up, and
   // Shift goes down only after the key before it, which must not be capitalised.
   at=Math.max(at,(lastUp.get(identity)??-Infinity)+15,shiftUp+10+lead,lastDown+5+lead);
   const modifiers=descriptor.shift?8:0,up=at+hold,pair=id++;
   if(descriptor.shift){
    shiftUp=up+this.uniform(20,90);
    events.push({at:at-lead,down:true,id:'shift-'+pair,params:{key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,modifiers:8},raw:true},
     {at:shiftUp,down:false,id:'shift-'+pair,params:{key:'Shift',code:'ShiftLeft',windowsVirtualKeyCode:16,modifiers:0}});
   }
   const physical={key:descriptor.key||name,code:descriptor.code,windowsVirtualKeyCode:descriptor.windowsVirtualKeyCode,modifiers};
   events.push({at,down:true,id:pair,character:!erase,params:erase?physical:{...physical,text:name,unmodifiedText:descriptor.base}},{at:up,down:false,id:pair,params:physical});
   lastUp.set(identity,up);lastDown=at;previous=name;
  });
  const first=Math.min(...events.map(event=>event.at));
  return events.map(event=>({...event,at:event.at-first})).sort((x,y)=>x.at-y.at);
 }
}

// Browser key descriptors for the US ASCII layout. Other Unicode characters
// retain their text and key value; no physical-layout equivalence is claimed.
export function keyDescriptor(text) {
 if(/^[a-z]$/i.test(text))return {key:text,code:'Key'+text.toUpperCase(),windowsVirtualKeyCode:text.toUpperCase().charCodeAt(0),base:text.toLowerCase(),shift:text!==text.toLowerCase()};
 if(/^[0-9]$/.test(text))return {key:text,code:'Digit'+text,windowsVirtualKeyCode:text.charCodeAt(0),base:text,shift:false};
 const shiftedDigits=')!@#$%^&*(',index=shiftedDigits.indexOf(text);
 if(index>=0)return {key:text,code:'Digit'+index,windowsVirtualKeyCode:48+index,base:String(index),shift:true};
 const punctuation=[['`~','Backquote',192],['-_','Minus',189],['=+','Equal',187],['[{','BracketLeft',219],[']}','BracketRight',221],['\\|','Backslash',220],[';:','Semicolon',186],["'\"",'Quote',222],[',<','Comma',188],['.>','Period',190],['/?','Slash',191],[' ','Space',32]];
 const match=punctuation.find(([chars])=>chars.includes(text));
 return match?{key:text,code:match[1],windowsVirtualKeyCode:match[2],base:match[0][0],shift:match[0].indexOf(text)>0}:{key:text,base:text,shift:false};
}

const NEIGHBOURS={a:'sq',b:'vn',c:'xv',d:'sf',e:'wr',f:'dg',g:'fh',h:'gj',i:'uo',j:'hk',k:'jl',l:'k',m:'n',n:'bm',o:'ip',p:'o',r:'et',s:'ad',t:'ry',u:'yi',v:'cb',w:'qe',z:'x'};
// US touch-typing map: row stagger in key widths and the finger for each key.
const ROWS=[['`1234567890-=',0],['qwertyuiop[]\\',1.5],["asdfghjkl;'",1.75],['zxcvbnm,./',2.25]];
const FINGERS={L5:'`1qaz',L4:'2wsx',L3:'3edc',L2:'45rtfgvb',R2:'67yuhjnm',R3:'8ik,',R4:'9ol.',R5:"0-=p[]\\;'/"};
const PLACES=new Map();
ROWS.forEach(([row,offset],y)=>[...row].forEach((base,column)=>{
 const finger=Object.entries(FINGERS).find(([,keys])=>keys.includes(base))?.[0];
 if(finger)PLACES.set(base,{base,finger,x:offset+column,y});
}));
function keyPlace(text) {
 if(typeof text!=='string')return null;
 return PLACES.get(keyDescriptor(text).base?.toLowerCase())||null;
}
