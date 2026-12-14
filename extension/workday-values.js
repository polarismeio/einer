// Answers for Workday's standard fields, taken only from the saved profile.
// Anything the profile does not state is left for the applicant.
import {screeningPreference,residencyStates,usLocation} from './questions.js';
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
 if(!profile.workHistory?.length)return null;
 const own=names.map(company).filter(Boolean);
 if(!own.length)return null;
 const worked=profile.workHistory.some(role=>own.some(name=>company(role.company).split(' ').join('').includes(name.split(' ').join(''))));
 return worked?null:'No';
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

export function standardAnswer(field,profile,context={}){
 const label=field.label.toLowerCase().replace(/[’]/g,"'").replace(/\s*\((?:optional|required)\)/g,'').trim();
 const text=value=>value?{value}:null;
 if(field.type==='checkbox'&&requiredAgreement(field.label))return {check:true};
 if(field.section==='work'){
  const role=profile.workHistory?.[field.index];
  if(!role)return null;
  const current=ongoing(role.endDate);
  if(/^job title|^title$/.test(label))return text(role.title);
  if(/^(company|employer)( name)?$/.test(label))return text(role.company);
  if(label==='location')return text(role.location);
  if(/currently work here/.test(label))return current?{check:true}:null;
  if(/^from\b/.test(label))return parseDate(role.startDate);
  if(/^to\b/.test(label))return current?null:parseDate(role.endDate);
  if(/description/.test(label))return text(role.description);
  return null;
 }
 if(field.section==='education'){
  const school=profile.education?.[field.index];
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
 if(/^(postal|post|zip) ?code$/.test(label))return text(profile.postalCode);
 if(/^country( ?\/ ?territory)?$/.test(label)){
  const country=locationCountry(profile.location);
  return country?{value:country,replace:true}:null;
 }
 if(/linkedin/.test(label))return text(profile.linkedinUrl);
 const former=formerEmployee(field.label,profile,context.employer||[]);
 return former?{value:former}:null;
}
