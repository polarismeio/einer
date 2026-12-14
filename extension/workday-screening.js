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

export function screeningKey(label){
 const q=label.toLowerCase().replace(/\./g,'').replace(/[?*:\s]+$/,'').replace(/\s+/g,' ');
 if(/\b(sms|text messages?)\b/.test(q)&&/\b(next steps|interview|recruiting|recruitment|application|appointments?)\b/.test(q)&&
    !/marketing|promotional|advertis|do not (?:want|wish)|^opt out|unsubscribe from/.test(q))return 'smsNotifications';
 if(/\b(not|never|without|unable|unwilling|except|disagree|certify|attest)\b/.test(q))return '';
 if(/^are you (?:currently )?(?:at least 18(?: years old)?|18 years (?:of age |old )?or older)$/.test(q))return 'age18';
 if(/^are you (?:currently )?(?:legally )?eligible to work in (?:the )?(?:us|usa|united states(?: of america)?) and authori[sz]ed to work for [^?]+$/.test(q)&&!/(sponsor|visa|citizen|clearance|permit|future)/.test(q))return 'workAuthorization';
 if(/^(?:what is your )?(?:desired|expected|target) total annual (?:compensation|salary|pay)(?: in usd)?$/.test(q))return 'compensation';
 if(/^(?:are you |would you be )?(?:willing|open) to (?:relocate|relocation|move)$/.test(q))return 'relocation';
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

export async function screeningFallback(fields,profile,job,request){
 const answers=screeningValues(profile);
 const result=[];
 const hints={experienceRequirement:/experience|professional background/i,educationRequirement:/educat|degree|qualification/i,
  sponsorship:/sponsor/i,workAuthorization:/\b(?:u\.?s\.?a?|united states)\b/i,age18:/\b18\b|eighteen/i,
  highSchoolDiploma:/high school|ged/i,contactMethod:/contact|reach you/i,relocation:/relocat|move|moving/i,
  relatives:/relative|family/i,drugTest:/drug|substance/i,compensation:/compensation|salary|pay|remuneration/i};
 const pending=fields.filter(f=>f.label.length<=500&&!f.multiline&&!screeningKey(f.label)&&
  !/\b(password|ssn|race|disability|gender|veteran|orientation|consent|signature|sms|marketing|attest|not|without|never|unable|unwilling)\b|verification code|@/i.test(f.label)&&
  Object.values(hints).some(re=>re.test(f.label)));
 for(let i=0;i<pending.length;i+=24){
  const batch=pending.slice(i,i+24);
  try{
   const {keys}=await request('/applications/workday-screening',{profileId:profile.id,legacyProfile:profile.browserScoped!==true,
    company:job?.company||'',description:job?.description||'',labels:batch.map(f=>f.label),answers});
   if(!Array.isArray(keys)||keys.length!==batch.length)continue;
   batch.forEach((field,index)=>{
    const key=keys[index];
    if(!Object.hasOwn(hints,key)||!hints[key].test(field.label))return;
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
