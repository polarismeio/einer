import {category,mapQuestions,allowedMapping} from './questions.js';
import {cleanQuestion,reversedQuestion,screeningFallback,screeningTopics} from './workday-screening.js';

// Keep the meaning of a verified question across sites. Always resolve its value
// from the current profile. Never persist labels, options or applicant answers.
const storageKey='verifiedQuestionKeysV1';
const reusable=new Set(['contactMethod','relocation','compensation']);
const extra=new Set(['contactMethod','relocation','relatives','drugTest','age18','highSchoolDiploma']);
const unsafe=/password|verification code|social security|captcha|consent|privacy|attest|certify|signature|@|https?:|\b(?:otp|ssn|pin|agree|marketing|subscribe)\b/i;
// Send only bounded, common screening choices. Omit arbitrary labels such as
// names from a referral list. Keep matching and response validation on the
// original label, even when the classifier sees extra context.
function classifierLabel(field){
 const {label,options}=field;
 if(!Array.isArray(options)||options.length<2||options.length>8)return label;
 const safe=/^(?:yes|no|phone(?: call)?|telephone|e-?mail(?: address)?|sms|text(?: message)?|remote|hybrid|on[- ]?site|(?:usd ?)?\$?\d[\d,]*k?(?:\s*(?:to|[-–—])\s*\$?\d[\d,]*k?)?(?: weeks?| days?| usd)?)$/i;
 if(!options.every(o=>typeof o==='string'&&o.length<=45&&safe.test(o)))return label;
 const hint=label+' [Options: '+options.join(' | ')+']';
 return hint.length<=500?hint:label;
}
const fingerprint=async label=>{
 const bytes=new TextEncoder().encode(cleanQuestion(label));
 const hash=await crypto.subtle.digest('SHA-256',bytes);
 return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
};
async function readCache(){
 try{
  const data=await globalThis.chrome?.storage?.local?.get(storageKey);
  return data?.[storageKey]||{};
 }catch{return {};}
}
function reusableKey(label,key){
 if(!reusable.has(key)||unsafe.test(label)||reversedQuestion(label))return false;
 return key==='compensation'?allowedMapping(label,key):screeningTopics(label).includes(key);
}
export async function rememberQuestions(mapping,verified){
 const entries=verified.filter(f=>mapping.get(f.label)===f.key&&reusableKey(f.label,f.key));
 if(!entries.length||!globalThis.chrome?.storage?.local)return;
 try{
  const saved=await readCache();
  for(const {label,key} of entries)saved[await fingerprint(label)]=key;
  await chrome.storage.local.set({[storageKey]:Object.fromEntries(Object.entries(saved).slice(-256))});
 }catch{/* Storage is optional. Never interrupt the application. */}
}

// Drafting and applicant contact details have separate pipelines. Only classify
// short screening questions here, including those rejected by free-text AI.
export function screeningCandidate(field){
 return ['select','radio','combobox','text','number'].includes(field.type)&&
  !unsafe.test([field.label,field.help,field.section].join(' '))&&
  !/\b(?:references?|emergency|manager|supervisor|recruiter|describe|explain|why|tell us about|if yes)\b/i.test(field.label)&&
  (screeningTopics(field.label).some(key=>!key.endsWith('Requirement'))||
   /\b(?:earnings|remuneration|comp|visa|authori[sz]\w*|eligible|citizen\w*|qualify|lawful\w*|right to work|referr\w*|city|town)\b/i.test(field.label));
}

export async function matchQuestions(fields,profile,job,request,{workday=false}={}){
 const mapping=new Map(),general=[],screening=[],seen=new Set();
 const cache=await readCache();
 const hasCache=Object.keys(cache).length>0;
 const context=new Map(),failures=new Set();
 const classify=async(path,body)=>{
  try{
   const response=await request(path,{...body,labels:body.labels.map(label=>context.get(label)||label)});
   if(Array.isArray(response?.keys)&&response.keys.length===body.labels.length)return response;
  }catch{/* The caller can still resolve local answers. */}
  for(const label of body.labels)failures.add(label);
  return {keys:[]};
 };
 for(const field of fields){
  const {label}=field;
  if(!label||label.length>500||field.kind||field.occupied||field.status!=='manual'||category(label)||unsafe.test(label)||reversedQuestion(label))continue;
  if(hasCache){
   try{
    const key=cache[await fingerprint(label)];
    if(reusableKey(label,key)){mapping.set(label,key);continue;}
   }catch{/* Continue with classification. */}
  }
  const hint=classifierLabel(field);
  context.set(label,context.has(label)&&context.get(label)!==hint?label:hint);
  const topics=screeningTopics(label);
  if(!field.multiline&&topics.some(key=>extra.has(key)||workday&&key.endsWith('Requirement')&&field.choiceControl)){
   screening.push(field);
  }else if(!seen.has(label)){
   seen.add(label);
   general.push(field);
  }
 }
 const [classified,screened]=await Promise.all([
  mapQuestions(general,classify),
  screeningFallback(screening,profile,workday?job:null,classify)
 ]);
 for(const [label,key] of classified)mapping.set(label,key);
 const qualifications=[];
 for(const answer of screened){
  const field=screening.find(f=>f.id===answer.id);
  const key=answer.instruction.key;
  if(extra.has(key))mapping.set(field.label,key);
  else if(workday&&key.endsWith('Requirement'))qualifications.push(answer);
 }
 return {mapping,qualifications,failures};
}
