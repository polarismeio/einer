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
  return {x:x+clamp(this.normal()*width/10,-sx,sx),y:y+clamp(this.normal()*height/10,-sy,sy)};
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
  let jitter=0;const points=[];
  for(let i=1;i<=count;i++){
   const t=i/count,u=clamp(cdf(t)/total,0,1),fade=Math.sin(Math.PI*u);
   jitter=0.93*jitter+this.normal()*0.4;
   const arc=fade*bend+Math.sin(2*Math.PI*u)*wave+fade*fade*jitter;
   points.push({x:clamp(start.x+dx*u+nx*arc,0,bounds.width-1),y:clamp(start.y+dy*u+ny*arc,0,bounds.height-1),at:duration*t});
  }
  points[points.length-1]={x:end.x,y:end.y,at:duration};return points;
 }
 wheel(delta){
  let remaining=delta;const ticks=[];
  while(Math.abs(remaining)>0.01){const step=Math.sign(remaining)*Math.min(Math.abs(remaining),this.uniform(80,140));ticks.push({delta:step,gap:this.delay(85)});remaining-=step;}
  return ticks;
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
