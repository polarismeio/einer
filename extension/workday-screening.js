// Resolve direct questions locally. For unfamiliar wording the model can only
// reference a saved answer or an independently grounded qualification result.
const defaults={age18:'Yes',highSchoolDiploma:'Yes',workAuthorization:'Yes',relocation:'No',smsNotifications:'Yes',relatives:'',drugTest:'Yes',contactMethod:'Email',sponsorship:'',compensation:''};
export function screeningValues(profile){
 const saved=profile.applicationAnswers||{};
 const values={};
 for(const [key,initial] of Object.entries(defaults)){
  const value=saved[key]??initial;
  if(key==='compensation'){
   const amount=String(value).replace(/^\$/,'').replace(/,/g,'');
   if(/^[1-9]\d{0,8}$/.test(amount))values[key]=amount;
  }else if((key==='contactMethod'?['Email','SMS','Phone']:['Yes','No']).includes(value))values[key]=value;
 }
 return values;
}

export function cleanQuestion(label){
 return label.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ')
  .replace(/^\s*\**\s*(?:required\s*:\s*)?/,'').replace(/\s*(?:\*+\s*(?:required)?|\((?:required|optional)\))\s*$/,'').trim();
}
export function reversedQuestion(label){
 return /\b(not|never|without|unable|unwilling|except|disagree|certify|attest|cannot|unavailable|opposed|against|avoid|uncomfortable|decline|refuse|ineligible|unauthorized)\b|n['’]t\b/i.test(label);
}
export function screeningKey(label){
 const q=cleanQuestion(label).replace(/\./g,'').replace(/[?*:\s]+$/,'').replace(/\s+/g,' ');
 if(/\b(sms|text messages?)\b/.test(q)&&/\b(next steps|interview|recruiting|recruitment|application|appointments?)\b/.test(q)&&
    !/marketing|promotional|advertis|do not (?:want|wish)|^opt out|unsubscribe from/.test(q))return 'smsNotifications';
 if(reversedQuestion(q))return '';
 if(/^are you (?:currently )?(?:at least 18(?: years old)?|18 years (?:of age |old )?or older)$/.test(q))return 'age18';
 if(/^are you (?:currently )?(?:legally )?eligible to work in (?:the )?(?:us|usa|united states(?: of america)?) and authori[sz]ed to work for [^?]+$/.test(q)&&!/(sponsor|visa|citizen|clearance|permit|future)/.test(q))return 'workAuthorization';
 if(/^(?:what is your )?(?:desired|expected|target) total annual (?:compensation|salary|pay)(?: in usd)?$/.test(q))return 'compensation';
 if(/^(?:(?:are you |would you be )?(?:willing|open) to (?:relocate|relocation|move|relocating|moving)|would you (?:consider|be willing to consider) (?:moving|relocating|relocation)|can you relocate)(?: for (?:this|the) (?:job|opportunity|position|role))?(?: if (?:needed|required|necessary))?$/.test(q))return 'relocation';
 if(/^(?:how (?:would you (?:prefer|like) to be contacted|do you prefer (?:we|to be) contact(?:ed)?(?: you)?|should we (?:reach|contact) you)|what(?: is|'s) (?:the )?best way to (?:reach|contact) you)$/.test(q))return 'contactMethod';
 if(/^(?:would you (?:take|undergo|submit to)|are you open to taking) (?:a )?(?:pre[- ]employment )?drug (?:test|screening|screen)(?: if (?:needed|required))?$/.test(q))return 'drugTest';
 if(/^(?:what is your )?preferred (?:contact method|method of contact)$/.test(q))return 'contactMethod';
 if(/^(?:are you |would you be )?willing to (?:take|undergo|submit to) (?:a )?drug (?:test|screening|screen)(?: if (?:required|the position requires))?$/.test(q))return 'drugTest';
 if(/^(?:do you have|are there) (?:any )?(?:relatives|family members) (?:currently )?(?:working|employed) (?:for|at|by) /.test(q))return 'relatives';
 return '';
}

export function savedInstruction(key,value,field){
 if(!value)return null;
 if(field.type==='checkbox')return key==='smsNotifications'&&value==='Yes'?{check:true}:null;
 return {value,key:key==='compensation'?'annualSalary':key};
}

const hints={experienceRequirement:/experience|professional background/i,educationRequirement:/educat|degree|qualification/i,
  sponsorship:/sponsor/i,workAuthorization:/\b(?:u\.?s\.?a?|united states)\b/i,age18:/\b(?:18|eighteen)\b(?=.{0,30}\b(?:years?|older|above|age|over)\b|\+)|\b(?:age|at least|over|turned)\b.{0,10}\b(?:18|eighteen)\b/i,
  highSchoolDiploma:/high school|\bged\b/i,contactMethod:/contact|reach you|(?:communication|communicate) (?:channel|method)|preferred (?:channel|means) of communication/i,relocation:/\b(?:relocat\w*|move|moving|relo)\b/i,
  relatives:/relative|family/i,drugTest:/drug|substance/i,compensation:/\b(?:compensation|salary|pay|remuneration)\b/i};

export function screeningTopics(label){
 if(reversedQuestion(label)||/\b(password|ssn|race|disability|gender|veteran|orientation|consent|signature|sms|marketing|privacy|agree|why|explain|describe|how much|when|where|which city|assistance|reimbursement|allowance|package|expenses|costs?|refusal|opposition|if yes)\b|verification code|@|https?:/i.test(label))return [];
 return Object.keys(hints).filter(key=>{
  if(key==='workAuthorization'&&!/\b(?:work|employ\w*|eligible|authori[zs]\w*)\b/i.test(label))return false;
  if(key==='relocation'&&/\b(?:and|or|where|travel|commute|office|cities|location|country|countries)\b/i.test(label))return false;
  if(key==='contactMethod'&&/\b(?:number|address|emergency|reference|manager|relatives?|permission|may we|can we contact your|e-?mail|phone)\b/i.test(label))return false;
  if(key==='drugTest'&&(!/\b(?:testing|screening|screen|test)\b/i.test(label)||/\b(?:results?|passed|failed|history|consent|alcohol|criminal)\b/i.test(label)))return false;
  if(key==='relatives'&&/\b(?:name|names|list|who|details|address)\b/i.test(label))return false;
  return hints[key].test(label);
 });
}
export async function screeningFallback(fields,profile,job,request){
 const saved=screeningValues(profile);
 const result=[];
 const pending=fields.filter(f=>f.label.length<=500&&!f.multiline&&!screeningKey(f.label)&&
  screeningTopics(f.label).some(key=>Object.hasOwn(saved,key)||key.endsWith('Requirement')&&job?.description&&f.choiceControl));
 for(let i=0;i<pending.length;i+=24){
  const batch=pending.slice(i,i+24);
  const topics=new Set(batch.flatMap(f=>screeningTopics(f.label)));
  const answers=Object.fromEntries(Object.entries(saved).filter(([key])=>topics.has(key)));
  try{
   const {keys}=await request('/applications/workday-screening',{profileId:profile.id,legacyProfile:profile.browserScoped!==true,
    company:job?.company||'',description:job?.description||'',labels:batch.map(f=>f.label),answers});
   if(!Array.isArray(keys)||keys.length!==batch.length)continue;
   batch.forEach((field,index)=>{
    const key=keys[index];
    if(!screeningTopics(field.label).includes(key))return;
    if(key==='age18'&&/under|below|younger|less than/i.test(field.label))return;
    if(key==='workAuthorization'&&!/work|employ|eligible|authori[zs]/i.test(field.label))return;
    if(key==='workAuthorization'&&/sponsor|visa|citizen|future/i.test(field.label))return;
    if(key==='compensation'&&/current|previous|hourly|minimum|history/i.test(field.label))return;
    const qualified=key==='educationRequirement'||key==='experienceRequirement';
    const value=qualified?(job?.description&&field.choiceControl?'Yes':''):answers[key];
    const instruction=savedInstruction(key,value,field);
    if(instruction)result.push({id:field.id,instruction});
   });
  }catch{/* Keep unsupported questions open for review. */}
 }
 return result;
}
