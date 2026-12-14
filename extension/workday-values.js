// Answers for Workday's standard fields, taken only from the saved profile.
// Anything the profile does not state is left for the applicant.
import {isPostalCode,screeningPreference,residencyStates,usLocation} from './questions.js';
import {screeningKey,screeningValues,savedInstruction} from './workday-screening.js';
import {phoneParts} from './phone.js';

const regionNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const countries=new Map();
for(let i=0;i<676;i++){
 const code=String.fromCharCode(65+Math.floor(i/26),65+i%26),name=regionNames.of(code);
 if(name&&name!==code)countries.set(name.toLowerCase(),name);
}
export function locationCountry(location=''){
 const end=location.split(',').at(-1).trim().toLowerCase().replace(/\./g,'');
 if(/^(us|usa|united states of america)$/.test(end))return 'United States';
 return countries.get(end)||'';
}

const months=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
export const ongoing=value=>/^\s*(present|current|now|ongoing)\s*$/i.test(value||'');
// Never invent a month: a year on its own stays a year.
export function parseDate(value=''){
 const text=value.trim().toLowerCase();
 let match=text.match(/^([a-z]{3,9})\.?,?\s+((?:19|20)\d{2})$/);
 if(match){const month=months.indexOf(match[1].slice(0,3))+1;return month?{month:String(month).padStart(2,'0'),year:match[2]}:null;}
 match=text.match(/^(\d{1,2})[/.-]((?:19|20)\d{2})$/);
 if(match)return Number(match[1])>=1&&Number(match[1])<=12?{month:match[1].padStart(2,'0'),year:match[2]}:null;
 match=text.match(/^((?:19|20)\d{2})-(\d{1,2})(?:-\d{1,2})?$/);
 if(match)return Number(match[2])>=1&&Number(match[2])<=12?{month:match[2].padStart(2,'0'),year:match[1]}:null;
 match=text.match(/^((?:19|20)\d{2})$/);
 return match?{year:match[1]}:null;
}

const company=text=>(text||'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// "Have you worked for us before?" is answered from the recorded history.
export function formerEmployee(label,profile,names){
 if(!/\b(previously|formerly|ever|before)\b.*\b(work|worked|employ|employed|contractor)|\b(former|previous) (employee|worker)\b/i.test(label))return null;
 if(/\b(?:relatives?|family|spouse|references?)\b/i.test(label))return null;
 if(!profile.workHistory?.length)return (profile.applicationAnswers?.employmentFallback??'No')||null;
 const own=names.map(company).filter(Boolean);
 if(!own.length)return null;
 const worked=profile.workHistory.some(role=>{
  const employer=company(role.company).replace(/ (inc|llc|corp|ltd)$/, '');
  return employer&&(own.some(name=>employer.replaceAll(' ','').includes(name.replaceAll(' ','')))||
   (' '+company(label)+' ').includes(' '+employer+' '));
 });
 return worked?null:(profile.applicationAnswers?.employmentFallback??'No')||null;
}

// Agreements an application cannot proceed without. Anything that signs away
// more than that stays with the applicant.
export function requiredAgreement(label){
 const text=label.replace(/\s*\*+\s*$/,'').replace(/\s+/g,' ').trim();
 return /^(?:yes[,.]? )?(?:by (?:checking|ticking|selecting) this box,? )?i (?:have read|acknowledge|accept|agree|consent|certify|confirm|understand|declare|attest)\b/i.test(text)&&
  /privacy|terms|conditions|data protection|personal (?:data|information)|\b(?:true|accurate|correct)\b/i.test(text)&&
  !/market|newsletter|job alerts?|talent (?:pool|community|network)|(?:future|other) (?:role|job|position|opportunit)|third[- ]part|contact me|promotion|sms|text message|whatsapp|background (?:check|screening|investigation)|drug|arbitrat|waiv|non[- ]?compet/i.test(text);
}

// Keep the applicant's job-country answer separate from U.S. eligibility,
// citizenship, and questions combining authorization with sponsorship.
function screeningAnswer(label,answers={}){
 const question=label.replace(/\s+/g,' ').replace(/[?*:.\s]+$/,'');
 const authorization=question.match(/^(?:are you (?:currently )?(?:legally |lawfully )?(?:authori[sz]ed|eligible|permitted) to work in|do you (?:currently )?have (?:the )?(?:legal )?right to work in) (.+)$/);
 if(authorization){
  const place=authorization[1].replace(/^the /,'');
  if(place==='spain'||/^(?:this )?country (?:where |that |in which )?you(?: are|'re) applying(?: (?:for|in|to))?$/.test(place)||
     /^country (?:of application|of employment|where (?:the|this) (?:role|position|job) is located)$/.test(place))
   return {value:'Yes',key:'jobAuthorization'};
 }
 const topic=question.replace(/^(?:what is your |what's your |your |please (?:provide|enter) your )/,'');
 const preference=screeningPreference(question);
 if(preference)return preference;

 const salary=topic.match(/^(?:desired|expected|target) (?:annual )?(?:base )?(?:salary|compensation|pay)\s*(.*)$/);
 if(!salary)return null;
 const units=salary[1].replace(/^\((.*)\)$/,'$1').replace(/^in (?:the )?/,'');
 const local=/^(?:local currency|currency of the country (?:you are|you're) applying (?:for|in|to))$/.test(units);
 if(units&&!local&&!/^(?:usd|us dollars)$/.test(units))return null;
 const amount=String(answers?.compensation||'').trim().replace(/^\$/,'').replace(/,/g,'');
 return /^[1-9]\d{0,8}$/.test(amount)?{value:amount,key:'annualSalary',local}:null;
}

// Imported schools may appear in a different order or with a shortened campus name.
function schoolName(name){
 return company(name).replace(/^uc (berkeley|davis|san diego|los angeles|irvine|riverside|santa barbara|santa cruz|merced|san francisco)$/,'university of california $1')
  .replace(/^university of california at /,'university of california ');
}
export function educationMatches(fields,schools=[]){
 const rows=new Map(),result=new Map(),blank=[],candidates=new Map();
 for(const field of fields.filter(f=>f.section==='education')){
  if(!rows.has(field.index))rows.set(field.index,[]);
  rows.get(field.index).push(field);
 }
 for(const [index,row] of rows){
  if(row.some(f=>f.duplicate))continue;
  const names=row.filter(f=>/^(school|university|institution)/i.test(f.label));
  if(names.length>1)continue;
  if(!row.some(f=>f.value)){blank.push(index);continue;}
  const school=schoolName(names[0]?.value);
  const value=re=>row.find(f=>re.test(f.label))?.value;
  const dates=[[value(/^from|first year/i),'startDate'],[value(/^to\b|last year|graduation/i),'endDate']];
  const major=value(/^field of study/i);
  if(!school&&!major&&!dates.some(([v])=>v))continue;
  candidates.set(index,schools.filter(entry=>{
   const name=schoolName(entry.institution);
   if(school&&school!==name&&!(school==='university of california'&&name.startsWith(school+' ')))return false;
   if(major&&entry.fieldOfStudy&&company(major)!==company(entry.fieldOfStudy))return false;
   return dates.every(([v,key])=>!v||!entry[key]||parseDate(v)?.year===parseDate(entry[key])?.year);
  }));
 }
 // Resolve unique rows first. Never use the same degree for two imported rows.
 const used=new Set();
 while(candidates.size){
  const singles=[...candidates].filter(([,list])=>list.length===1);
  const unique=singles.filter(([,list])=>singles.filter(([,other])=>other[0]===list[0]).length===1);
  if(!unique.length)break;
  for(const [index,[entry]] of unique){
   result.set(index,entry);
   used.add(entry);
   candidates.delete(index);
  }
  for(const [index,list] of candidates)candidates.set(index,list.filter(entry=>!used.has(entry)));
 }
 const remaining=schools.filter(entry=>!used.has(entry)&&![...candidates.values()].some(list=>list.includes(entry)));
 if(blank.length===remaining.length)blank.forEach((index,i)=>result.set(index,remaining[i]));
 return result;
}

// Workday can import other languages from the résumé. Only use an exact
// language match or a completely unused row, never another language's levels.
export function languageKey(field){
 if(field.section!=='language')return '';
 const label=field.label.toLowerCase().replace(/\((?:optional|required)\)/g,'').replace(/[’']/g,'').replace(/[^a-z]+/g,' ').trim();
 if(/^(?:(?:select|choose) (?:a |your )?)?language(?: name)?$/.test(label))return 'language';
 if(field.type==='checkbox'){
  const fluent=/^(?:(?:i am|im|are you|i consider myself|i am considered) )?fluent(?: in (?:this|the|this selected) language)?$/;
  const speak=/^(?:i speak|i can speak|do you speak|can you speak) this language fluently$/;
  return fluent.test(label)||speak.test(label)?'languageFluent':'';
 }
 const skill=label.match(/^(?:(?:level of )?(?:proficiency in |ability to |language ))?(read(?:ing)?|speak(?:ing)?|writ(?:e|ing)|written|spoken|oral)(?: (?:proficiency|ability|skill|skills|fluency|level|proficiency level))?$/)?.[1];
 if(!skill)return '';
 return skill.startsWith('read')?'languageRead':skill.startsWith('writ')?'languageWrite':'languageSpeak';
}

export function languageRow(fields,language){
 const rows=fields.filter(f=>languageKey(f)==='language');
 const match=rows.find(f=>f.value?.trim().toLowerCase()===language.toLowerCase());
 if(match)return match;
 return rows.find(f=>!f.value&&!fields.some(other=>other.section==='language'&&other.index===f.index&&other.value));
}

export function standardAnswer(field,profile,context={}){
 const label=field.label.toLowerCase().replace(/[’]/g,"'").replace(/\s*\((?:optional|required)\)/g,'').trim();
 const text=value=>value?{value}:null;
 if(field.type==='checkbox'&&requiredAgreement(field.label))return {check:true};
 if(field.section==='work')return null;
 if(field.section==='education'){
  const school=context.education?.get(field.index);
  if(!school)return null;
  if(/^(school|university|institution)/.test(label))return text(school.institution);
  if(label==='degree')return school.degree?{value:school.degree,key:'degree'}:null;
  if(/^field of study/.test(label))return text(school.fieldOfStudy);
  if(/\bgpa\b|overall result|grade/.test(label))return text(school.gpa);
  if(/^from\b|first year/.test(label))return parseDate(school.startDate);
  if(/^to\b|last year|graduation/.test(label))return ongoing(school.endDate)?null:parseDate(school.endDate);
  return null;
 }
 if(field.section)return null;
 if(field.selfIdentify){
  if(field.type==='text'&&/^(?:full )?name$/.test(label))return text(profile.name?.trim()||profile.linkedin?.fullName?.trim());
  if(label==='date'&&['date','text'].includes(field.type)){
   const today=new Date();
   const month=String(today.getMonth()+1).padStart(2,'0');
   const day=String(today.getDate()).padStart(2,'0');
   const year=String(today.getFullYear());
   return field.type==='date'?{month,day,year}:text([month,day,year].join('/'));
  }
 }
 const savedKey=screeningKey(label);
 if(savedKey)return savedInstruction(savedKey,screeningValues(profile)[savedKey],field);
 const screening=screeningAnswer(label,profile.applicationAnswers);
 if(screening)return screening;
 if(/how did you (first )?(hear|learn|find)|hear about (us|this)/.test(label))return {value:'LinkedIn',key:'source'};
 const parts=(profile.name||profile.linkedin?.fullName||'').trim().split(/\s+/);
 const phone=phoneParts(profile);
 if(/^(given|first) name(\(s\))?$/.test(label))return text(parts[0]);
 if(/^(family|last) name$/.test(label))return text(parts.slice(1).join(' '));
 if(/^e-?mail( address)?$/.test(label))return text(profile.email);
 if(/^phone device type$/.test(label))return phone.phone?{value:'Mobile'}:null;
 if(/^(country( ?\/ ?territory)? phone code|phone country code)$/.test(label))
  return phone.phoneCountry?{value:`${regionNames.of(phone.phoneCountry)} (${phone.phoneCountryCode})`,key:'phoneCode',replace:true}:null;
 if(/^phone( number)?$/.test(label))return text(phone.phone.startsWith('+')?'':phone.phone);
 if(/^city( or town)?$/.test(label))return text(profile.city);
 if(/^(state|state ?\/ ?province|province ?\/ ?state)$/.test(label)){
  const location=profile.location||'';
  if(usLocation(location)==='No'||context.country&&!/^united states(?: of america)?$/i.test(context.country))return null;
  const parts=location.split(',').map(s=>s.trim().replace(/\s+\d{5}(?:-\d{4})?$/,''));
  if(locationCountry(location)==='United States')parts.pop();
  const region=parts.at(-1)?.toLowerCase();
  const state=[...residencyStates].find(([code,name])=>code.toLowerCase()===region||name.toLowerCase()===region);
  const saved=profile.applicationAnswers?.residencyState;
  const code=state?.[0]||saved;
  return residencyStates.has(code)?{value:residencyStates.get(code),key:'state',code}:null;
 }
 if(/^(address line 1|street address|address)$/.test(label))return text(profile.addressLine);
 if(isPostalCode(label))return text(profile.postalCode);
 if(/^country( ?\/ ?territory)?$/.test(label)){
  const country=locationCountry(profile.location);
  return country?{value:country,replace:true}:null;
 }
 if(/linkedin/.test(label))return text(profile.linkedinUrl);
 const former=formerEmployee(field.label,profile,context.employer||[]);
 return former?{value:former}:null;
}

// Workday may reorder or omit roles. Row numbers group fields on the page only.
function workKey(label){
 const name=label.toLowerCase().replace(/[:*\s]+$/,'').trim();
 if(/^(company|employer|organization)( name)?$/.test(name))return 'company';
 if(/^(job title|position title|title)$/.test(name))return 'title';
 if(/^(from|start date|date from)$/.test(name))return 'startDate';
 if(/^(to|end date|date to)$/.test(name))return 'endDate';
 if(/^(job |work )?location$/.test(name))return 'location';
 if(/^(role |job |work )?description$/.test(name))return 'description';
 if(/^i currently work here$/.test(name))return 'current';
}

function matchingRole(row,history){
 const values=new Map();
 for(const field of row){
  const key=workKey(field.label);
  if(!key)continue;
  if(values.has(key))return null;
  values.set(key,field.value);
 }
 const today=values.get('current');
 const anchors=['company','title','startDate','endDate'].filter(key=>values.get(key));
 if(!values.get('company')&&!values.get('title')&&!(values.get('startDate')&&values.get('endDate')))return null;
 const matches=history.filter(role=>{
  if(today&&!ongoing(role.endDate))return false;
  return anchors.every(key=>{
   const raw=values.get(key);
   if(key.endsWith('Date')){
    const actual=parseDate(raw),expected=parseDate(role[key]||'');
    return actual&&expected&&actual.year===expected.year&&(!actual.month||actual.month===expected.month);
   }
   return company(raw)&&company(raw)===company(role[key]);
  });
 });
 return matches.length===1?matches[0]:null;
}

export function requiredWorkAnswers(fields,profile){
 const rows=new Map(),answers=new Map();
 for(const field of fields){
  if(field.section!=='work')continue;
  if(!rows.has(field.index))rows.set(field.index,[]);
  rows.get(field.index).push(field);
 }
 const matches=[...rows.values()].map(row=>({row,role:matchingRole(row,profile.workHistory||[])}));
 for(const {row,role} of matches){
  if(!role||matches.some(other=>other.row!==row&&other.role===role))continue;
  for(const field of row){
   if(!field.required||field.value||field.unavailable)continue;
   const key=workKey(field.label);
   if(!key)continue;
   if(key==='current'){
    if(field.type==='checkbox'&&ongoing(role.endDate))answers.set(field.id,{check:true});
    continue;
   }
   const value=role[key]?.trim();
   if(!value)continue;
   if(key.endsWith('Date')){
    const date=parseDate(value);
    if(date&&field.type==='date')answers.set(field.id,date);
   }else if(field.type==='text'&&!(field.maxLength>0&&value.length>field.maxLength)){
    answers.set(field.id,{value});
   }
  }
 }
 return answers;
}

// Match option meanings independently of the user's confidential selection.
export async function disabilityChoice(field,profile,request){
 const options=field.options;
 if(field.value||field.unavailable||options.length!==3||new Set(options).size!==3)return null;
 let answer=profile.applicationAnswers?.disability;
 try{
  if(answer===undefined||answer==='Default')answer=(await request('/applications/preferences')).disability;
  if(!['Yes','No','Decline'].includes(answer))return null;
  const known=options.map(option=>{
   const label=option.toLowerCase().replace(/[.,’']/g,'').replace(/\s+/g,' ').trim();
   if(/^(?:yes )?i have a disability or have had one in the past$/.test(label))return 'Yes';
   if(/^(?:no )?i do not have a disability and have not had one in the past$/.test(label))return 'No';
   if(/^i (?:do not want to|prefer not to|do not wish to|decline to) (?:answer|disclose)$/.test(label))return 'Decline';
  });
  const meanings=known.includes(undefined)
   ?(await request('/applications/disability-options',{question:field.question,options})).meanings:known;
  if(!Array.isArray(meanings)||meanings.length!==3||!['Yes','No','Decline'].every(key=>meanings.includes(key))||
     known.some((key,i)=>key&&key!==meanings[i]))return null;
  return {options,index:meanings.indexOf(answer)};
 }catch{return null;}
}
