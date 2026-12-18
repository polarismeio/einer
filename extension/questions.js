import {cleanQuestion,reversedQuestion,screeningKey,screeningValues} from './workday-screening.js';
import {zoneLabel} from './profile-timezone.js';
import {letterField,letterPrompt} from './letter.js';
// Classification uses question labels only. Resolve saved answers locally.
const byCode=new Map(Object.entries({
  AL:'alabama', AK:'alaska', AZ:'arizona', AR:'arkansas', CA:'california',
  CO:'colorado', CT:'connecticut', DE:'delaware', FL:'florida', GA:'georgia',
  HI:'hawaii', ID:'idaho', IL:'illinois', IN:'indiana', IA:'iowa',
  KS:'kansas', KY:'kentucky', LA:'louisiana', ME:'maine', MD:'maryland',
  MA:'massachusetts', MI:'michigan', MN:'minnesota', MS:'mississippi', MO:'missouri',
  MT:'montana', NE:'nebraska', NV:'nevada', NH:'new hampshire', NJ:'new jersey',
  NM:'new mexico', NY:'new york', NC:'north carolina', ND:'north dakota', OH:'ohio',
  OK:'oklahoma', OR:'oregon', PA:'pennsylvania', RI:'rhode island', SC:'south carolina',
  SD:'south dakota', TN:'tennessee', TX:'texas', UT:'utah', VT:'vermont',
  VA:'virginia', WA:'washington', WV:'west virginia', WI:'wisconsin', WY:'wyoming',
  DC:'district of columbia'
}));
export const residencyStates=new Map([...byCode].map(([code,name])=>[code,
 name.replace(/\b\w/g,c=>c.toUpperCase()).replace(' Of ',' of ')]));
const allEmployers='All companies';
export function contractScope(profile){
 const saved=profile.applicationAnswers?.contractNA;
 // Older clients saved their prefilled example even when left untouched.
 if(saved==null||saved==='Maven Clinic'||/^n\s*\/\s*a$/i.test(saved.trim()))return allEmployers;
 return saved==='Maven Clinic;'?'Maven Clinic':saved.trim();
}
export function serializeContractScope(value){
 // Keep an explicit single-employer selection distinct from the legacy default.
 return value.trim()==='Maven Clinic'?'Maven Clinic;':value.trim();
}

const states=new Set(byCode.keys());
const stateNames=new Set(byCode.values());
const regionNames=new Intl.DisplayNames(['en'],{type:'region',fallback:'none'});
const countries=new Set();
for(let i=0;i<676;i++){
 const code=String.fromCharCode(65+Math.floor(i/26),65+i%26);
 const name=regionNames.of(code);
 if(name&&name!==code&&code!=='US')countries.add(name.toLowerCase());
}
export function usLocation(value=''){
 const place=(value||'').toLowerCase().trim().replace(/\./g,'').replace(/\s+\d{5}(?:-\d{4})?$/,'');
 const end=place.split(',').at(-1).trim();
 if(place.includes('/')||place.includes(' or '))return '';
 if(/^(?:remote[ -]+)?(?:us|usa|united states( of america)?)$/.test(end))return 'Yes';
 if(end==='georgia')return '';
 if(countries.has(end)||['uk','south korea','united kingdom','england','scotland','wales','vietnam'].includes(end))return 'No';
 if(stateNames.has(end)||(place.includes(',')&&states.has(end.toUpperCase()))||/^(san francisco bay area|new york city metropolitan area|greater seattle area)$/.test(place))return 'Yes';
 return '';
}
export function cityRegions(location='',city=''){
 const parts=(location||'').split(',').map(x=>x.trim().toLowerCase().replace(/\s+\d{5}(-\d{4})?$/,''));
 if(parts[0]===city.toLowerCase())parts.shift();
 const region=parts[0];
 if(!region)return [];
 const name=byCode.get(region.toUpperCase())||region;
 const code=[...byCode].find(([,state])=>state===name)?.[0];
 return code?[name,code.toLowerCase()]:[name];
}
const us=/\b(?:usa|united states(?: of america)?|us (?:citizen|citizenship|employment|work)|(?:in|within|of) (?:the )?us)\b/;
const unsafeEligibility=/\b(?:or|and|not|without|except|visa|sponsor\w*|residen\w*|clearance|restrictions?|unrestricted|permanent\w*|future|proof|provide|verify|confirm|agree|certify|attest|outside|canada|uk|citizenship status)\b|n['’]t\b/;
const excludedPay=/\b(?:hour\w*|hr|week\w*|month\w*|daily|per day|total|ote|equity|bonus|commission|current\w*|past|previous|history|last|minimum|maximum|currency|cad|gbp|eur|inr|aud|nzd|jpy|sgd|chf|brl|mxn|canadian|canada|australian|agree|comfortable|acceptable|align\w*|within|confirm|negotiable|open to|does|is your|are you willing)\b|[£€₹]/;
function normalized(label){
 return cleanQuestion(label.split(' — ')[0]).replace(/\s*\((?:required|optional|select one|mark all that apply|select all that apply)\)|\*/g,'').replace(/[.]/g,'').replace(/[-/]/g,' ').replace(/\s+/g,' ').trim();
}
// A long export-control definition may list several statuses before the actual question.
function personLabel(label){
 return normalized(label).replace(/["“”]/g,'').replace(/\bu s\b/g,'us');
}
const personTerm=/\b(?:us|united states) person\b/;
const preferences={availability:'2 weeks',currency:'USD'};
export function screeningPreference(label){
 const question=normalized(label).replace(/[? :]+$/,'');
 const topic=question.replace(/^(?:what is your |what's your |your |please (?:provide|enter|select|choose) (?:your |the )?)/,'');
 if(/^(?:(?:when|how soon) (?:could|can|would) you (?:be able to )?join (?:us|our team|the team)|how much notice (?:would|do) you need to give(?: (?:to )?your (?:current )?employer)?)$/.test(question)||
    /^how soon can you join us\??(?: \(notice period\))?$/.test(question)||
    /^(?:availability to start(?: work| employment| (?:the|this) (?:role|position))?|(?:earliest )?start availability|(?:current )?notice period)$/.test(topic)||
    /^(?:when (?:can|could|would) you (?:be available to )?start|when are you available to start|how soon (?:can|could) you start)(?: work| employment| (?:the|this) (?:role|position))?$/.test(question))
  return {value:preferences.availability,key:'availability'};

 if(/^(?:(?:preferred|desired|expected|annual|base|salary|compensation|pay|payment|remuneration) )*currency(?: code| preference| for (?:your )?(?:desired |expected )?(?:salary|compensation|pay))?$/.test(topic)||
    /^(?:what|which) currency (?:do you prefer|is (?:your |the )?(?:desired |expected )?(?:salary|compensation|pay)(?: in)?)$/.test(question))
  return {value:preferences.currency,key:'currency'};
 return null;
}
export function isPostalCode(label){
 const q=normalized(label).replace(/[()_]/g,' ').replace(/\s+/g,' ').trim();
 return /^(?:(?:what is |what[’']s )?your |enter (?:your )?)?(?:current |home |residential )?(?:zip(?: ?code)?|post(?:al)? ?code|zip(?: ?code)? (?:or )?postal(?: ?code)?|postal(?: ?code)? (?:or )?zip(?: ?code)?)[? :]*$/.test(q);
}

export function category(label){
 if(isPostalCode(label))return 'postalCode';
 const screening=screeningKey(label);
 if(screening&&screening!=='smsNotifications')return screening;
 const preference=screeningPreference(label);
 if(preference)return preference.key;
 const q=normalized(label);
 if(/^are you (?:18(?: years(?: of age| old)?)? or (?:older|above)|at least 18(?: years(?: old| of age)?)?)[? :]*$/.test(q))return 'age18';
 if(/^do you (?:have|hold|possess) (?:a )?high school diploma(?: (?:or )?(?:ged|equivalent))?[? :]*$/.test(q))return 'highSchoolDiploma';
 if(/^(?:in office hybrid remote preference|(?:preferred )?(?:work arrangement|work mode|workplace type)(?: preference)?|work location preference|what is your preferred (?:work arrangement|work mode|workplace type))[? :]*$/.test(q))return 'workArrangement';
 const person=personLabel(label);
 if(personTerm.test(person)){
  if(/\b(tax|irs|fatca|attest|certify|consent|agree|penalty|signature|non us)\b/.test(person))return '';
  const question=person.match(/\b(?:are you (?:currently )?a|do you qualify as a) (?:us|united states) person(?: (?:as defined (?:above|below)|under (?:the )?itar))?[? :]*$/);
  if(!question)return '';
  const prefix=person.slice(0,question.index);
  if(!prefix||(/\b(?:itar|export|ear)\b/.test(prefix)&&!prefix.includes('?')))return 'usPerson';
  return '';
 }
 if(/^are you (?:legally )?authori[sz]ed to work in (?:the )?(?:us|usa|united states) without (?:visa )?sponsorship[? :]*$/.test(q))return 'authorizedWithoutSponsorship';
 if(reversedQuestion(q))return '';
 if((us.test(q)||q.startsWith('us citizen'))&&!unsafeEligibility.test(q)){
  if(/^do you (?:currently )?have (?:the )?(?:legal )?right to work in (?:the )?(?:us|usa|united states(?: of america)?)[? :]*$/.test(q))return 'workAuthorization';
  if(/^(?:are you (?:currently )?(?:a )?(?:(?:us|usa|united states) citizen|citizen of (?:the )?(?:us|usa|united states(?: of america)?))|(?:us|usa|united states) citizen|do you hold us citizenship)[? :]*$/.test(q))return 'citizenship';
  if(/^(?:are you|are you currently|are you presently|are you now) (?:legally |lawfully )?(?:authori[sz]ed|eligible|permitted) to work (?:legally |lawfully )?in (?:the )?(?:us|usa|united states(?: of america)?)(?: for [^?]+)?[? :]*$/.test(q))return 'workAuthorization';
 }
 if(/^(?:(?:are you|do you identify as|do you consider yourself) (?:a |as )?)?hispanic(?: (?:or )?latin[oax])?(?: origin| ethnicity)?[? :]*$/.test(q))return 'hispanic';
 if(!/\b(email|phone|code|url|bonus|source|hear|relationship|agency)\b/.test(q)){
  if(/^(?:employee )?referrals?(?:['’]s)?(?: name)?[? :]*$|^(?:name of )?(?:the |your )?referrer(?:['’]s)?(?: name)?[? :]*$|\bwho referred you\b|\b(?:referred|referral|referrer)\b.*\b(?:name|who)\b|\bname\b.*\b(?:referred|referrer)\b/.test(q))return 'referral';
  if(/^(?:were you referred|have you been referred|do you have (?:an? )?(?:employee )?referral)\b/.test(q))return 'hasReferral';
 }
 if(/\b(?:salary|compensation|base pay|annual pay|pay expectations?|pay requirements?|base comp|remuneration)\b/.test(q)&&
    /\b(?:expect\w*|desired|target\w*|seeking|looking for|requirement\w*|requested)\b|^(?:annual |base )?(?:salary|compensation|base pay)[? :]*$/.test(q)&&
    !excludedPay.test(q.replace(/^what is your /,'')))return 'compensation';
 if(/\bcontract(?:or|ed|ing|ual)?\b/.test(q)&&/\bcurrent(?:ly)?\b/.test(q)&&/\b(role|title|position)\b/.test(q))return 'contractRole';
 if(/\b(not|without|never|outside|unwilling|except|exclud\w*|consent|certify|acknowledge|attest|signature|agree|explain|provide details|why|if yes)\b|n['’]t\b/.test(q))return '';
 if(/\b(describe|tell us about)\b/.test(q)&&!/(gender|racial|race\b|ethnic|sexual orientation)/.test(q))return '';
 if(/^(?:do you identify as (?:a )?(?:transgender|trans)|are you transgender|transgender (?:identity|status))[? :]*$/.test(q))return 'transgender';
 if(/^(?:(?:what is your |your )?(?:current |home |residential )?city(?: of residence)?|(?:current )?location(?: *\(city\))?|city town|town city|(?:what|which) city do you (?:currently )?reside in|in (?:what|which) city do you (?:currently )?live|city \(location\)|what city (?:are you (?:currently )?(?:based|located) in|do you (?:currently )?live in))[? :]*$/.test(q))return 'city';
 if(/^(?:(?:in )?(?:which|what) (?:us )?state do you (?:hold|have|maintain) permanent residen(?:ce|cy)(?: in)?|(?:what is your |your )?(?:us )?state of permanent residen(?:ce|cy)|permanent residen(?:ce|cy) state)[? :]*$/.test(q))return 'residencyState';
 const kinds=[];
 if(!/what (?:kind|type)|which|how much|details|when |who |where |if you|exempt|independent|w o |already|currently have|able to|are you able/.test(q)&&/\bsponsor(?:ship|ed|ing)?\b/.test(q)&&/\b(require\w*|need\w*|visa|employment|work authorization|sponsorship required)\b/.test(q)&&!/(authorized|eligible|legally|citizen|clearance|transfer|are you sponsored|have you)/.test(q))kinds.push('sponsorship');
 if(/^(?:(?:are you|do you|are you currently|do you currently|are you presently|currently) )?(?:currently )?(?:located|based|residing|reside|living|live|physically present|a resident) (?:in|within|of) (?:the )?(?:us|usa|united states(?: of america)?)(?:\s*\((?:us|usa)\))?[?*:\s]*$/.test(q))kinds.push('location');
 if(/\bgender\b/.test(q)&&!/(transgender|nonbinary|non binary|pronoun|birth|minority|woman|female|cisgender|gender expression)/.test(q))kinds.push('gender');
 if(/\b(race|racial|ethnicity|ethnic|ethnicities|racially)\b/.test(q)&&!/(hispanic|latino|latinx|minority|indigenous)/.test(q))kinds.push('race');
 if(/sexual orientation|sexual identity|sexuality/.test(q))kinds.push('orientation');
 if(!/what|type of|nature of|details/.test(q)&&/\b(disability|disabilities|disabled)\b/.test(q)&&!/(accommodation|adjustment|assistance|family|relative|veteran|caregiver|ever had|history of|previously)/.test(q))kinds.push('disability');
 if(/\b(veterans?|armed forces?|military service|active duty)\b/.test(q)&&!/(family|spouse|relative|dependent|reserve|clearance|disabled|national guard)/.test(q))kinds.push('veteran');
 return kinds.length===1?kinds[0]:'';
}
const privatePrompt=/sponsor|visa\b|authori[sz]|citizen|naturaliz|eligib|immigra|residen|locat|relocat|gender|sexual|ethnic|rac(e\b|ial)|minority|veteran|military|armed forces|disab|accommodat|medical|health condition|religio|pregnan|marital|\bage\b|birthday|birth date|criminal|convict|salary|compensation|pay range|hispanic|latino|notice period|start date|availab|signature|consent|certify|attest|acknowledge|background check|passport|password|verification|security code|social security|\bssn\b|email|phone|address|url\b|linkedin|cover letter|upload|referral|hear about|reference|demographic|pronouns|\beeoc?\b/i;
function privateDraft(label){
 // Technical questions can discuss email as a product metric. Keep actual
 // contact requests, addresses and requests for recipient lists private.
 if(/@|\b(?:your|provide|share|send|enter|give|upload|paste)\s+(?:(?:us|my|a|an|the|your)\s+)*e-?mail\b/i.test(label))return true;
 const technical=/\b(?:build|design|approach|implement|measure|improve|analyze|optimise|optimize)\b/i.test(label);
 const subject=technical?label.replace(/\be-?mail (?:engagement|list growth|list|marketing|campaigns?|deliverability|conversion|open rates?)\b/gi,'channel metric'):label;
 return privatePrompt.test(subject);
}
export function prompt(field){
 const label=field.label;
 if(zoneLabel.test(label.trim()))return null;
 if(letterField(field))return letterPrompt(field);
 if(personTerm.test(personLabel(label))||label.length>500)return null;
 if((!field.required&&!field.draftOptional)||!field.freeText||label.length<5||privateDraft(label)||!(/\b(why|what|which|how|describe|explain|share|tell|experience|skills?|projects?|motivation|interest|background|additional information|anything else|example|qualifications?|accomplishment|achievements?)\b/i.test(label)))return null;
 if(/^(do|did|are|is|can|will|would|have|has|must) you\b/i.test(label)&&!/\b(explain|describe|elaborate)\b/i.test(label))return null;
 const range=label.match(/\b(\d{1,4})\s*(?:[-–—]|to)\s*(\d{1,4})\s*words?\b/i);
 const minimum=Number(range?.[1]||label.match(/(?:minimum(?: of)?|at least)\s+(\d+)\s*words?/i)?.[1]||0);
 const words=minimum&&!range?200:Number(label.match(/\b(\d{1,4})[ -]*words?\b/i)?.[1]||200);
 const chars=Number(label.match(/\b(\d{1,5})[ -]*characters?\b/i)?.[1]||4000);
 if(minimum>Math.min(200,words))return null;
 return {label,...(minimum&&{minimum}),limit:Math.min(200,words),characters:Math.min(4000,chars,field.maxLength>0?field.maxLength:4000)};
}
const companyKey=text=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim().replace(/ (?:inc|incorporated|llc|ltd|limited|corp|corporation)$/,'');
export function directContractCompany(label){
 const parts=label.trim().replace(/\s+/g,' ').split(/\s*\?\s*/);
 if(parts.length!==2||!/^if (?:so|yes),? (?:please )?(?:list|provide|specify|state) (?:your )?(?:current )?(?:role|title|position|job title)[.! *]*$/i.test(parts[1]))return '';
 const match=parts[0].match(/^are you currently (?:employed by (.+?) in a contract(?:ed|ual) capacity|a contractor (?:at|for|with) (.+)|contracted (?:by|with) (.+)|working (?:at|for|with) (.+?) as a contractor)$/i);
 if(!match)return '';
 const name=companyKey(match.slice(1).find(Boolean));
 return /^(us|our company|this company|the company)$/.test(name)?'':name;
}
async function contractAnswer(field,profile,job,request){
 if(!field.freeText||privatePrompt.test(field.label))return '';
 const named=directContractCompany(field.label);
 const company=companyKey(job?.company||'')||named;
 const approved=contractScope(profile);
 if(!company||!(approved.toLowerCase()===allEmployers.toLowerCase()||approved.split(';').some(name=>companyKey(name)===company)))return '';
 // An ongoing or undated role at the named company needs review.
 if(profile.workHistory?.some(role=>companyKey(role.company||'')===company&&
   (!role.endDate?.trim()||/present|current|ongoing|now/i.test(role.endDate))))return '';
 const label=field.label.trim().replace(/\s+/g,' ');
 if(/\b(previously|ever|former|future|prior|past|salary|dates)\b/i.test(label))return '';
 if(named)return named===company?'N/A':'';
 const result=await request('/applications/contract-question',{company:job.company,label});
 return result?.currentContractRole===true?'N/A':'';
}

// Only labels enter the classifier. Bind its suggestions to the exact text scanned.
export function allowedMapping(label,key){
 if(reversedQuestion(label))return false;
 const q=normalized(label);
 if(/\b(?:not|never|except|without|attest|consent|certify|agree|signature|explain|why|if yes)\b/.test(q))return false;
 if(key==='compensation')return /\b(?:salary|compensation|pay|earnings|remuneration|base|comp)\b/.test(q)&&!excludedPay.test(q.replace(/^what is your /,''));
 if(key==='workAuthorization')return us.test(q)&&!unsafeEligibility.test(q)&&!q.includes('citizen')&&/authori[zs]|legally|lawful|eligible|right to|permission|permit/.test(q)&&/\b(?:work|employment)\b/.test(q);
 if(key==='citizenship')return us.test(q)&&!unsafeEligibility.test(q)&&/\bcitizen(ship)?\b/.test(q)&&!q.includes('work');
 const hints={
  city:/\b(city|town)\b/, residencyState:/\bstate\b.*\bpermanent\b|\bpermanent\b.*\bstate\b/,
  location:/\b(located|live|reside|based)\b/, sponsorship:/\b(need|require)\b.*sponsor/,
  referral:/referr.*name|name.*referr/, hasReferral:/referr/, contractRole:/contract.*(role|title|position)/,
  gender:/\bgender\b/, hispanic:/hispanic|latino/, race:/\brace\b|ethnic/,
  transgender:/transgender/, orientation:/sexual orientation/, disability:/disabilit/, veteran:/veteran/
 };
 if(key==='location'&&(!us.test(q)||unsafeEligibility.test(q)))return false;
 if(/accommodation|spouse|family|relative|history of|ever had|veteran.*disab|birth|minority|email|phone|code|relocat|\bor canada\b/.test(q))return false;
 return Object.hasOwn(hints,key)&&hints[key].test(q);
}

export async function mapQuestions(fields,request){
 const labels=[...new Set(fields.filter(f=>!f.kind&&!f.occupied&&f.status==='manual')
   .map(f=>f.label).filter(label=>label&&label.length<=500&&!isPostalCode(label)&&!screeningPreference(label)&&!directContractCompany(label)&&!personTerm.test(personLabel(label))&&!/password|verification code|social security|@/i.test(label)))];
 const mapping=new Map();
 for(let i=0;i<labels.length;i+=24){
  const batch=labels.slice(i,i+24);
  try{
   const {keys}=await request('/applications/map-questions',{labels:batch});
   if(!Array.isArray(keys)||keys.length!==batch.length)continue;
   batch.forEach((label,index)=>{
    const key=keys[index];
    if(!category(label)&&allowedMapping(label,key))mapping.set(label,key);
   });
  }catch{/* Local answers still work if the classifier is offline. */}
 }
 return mapping;
}

export async function answersFor(fields,profile,job,request,mapping=new Map()){
 const pending=fields.filter(f=>!f.kind&&f.status==='manual'&&!f.occupied);
 const fixed=[],open=[];
 for(const field of pending){
  const key=category(field.label)||mapping.get(field.label);
  if(key)fixed.push({field,key});
  else {const q=prompt(field);if(q)open.push({field,q});}
 }
 const answers=[];
 let failed=false;
 if(fixed.length){
  const saved=profile.applicationAnswers||{};
  let pay;
  if(job?.description&&fixed.some(item=>item.key==='compensation'&&screeningKey(item.field.label)!=='compensation')){
   try{
    const {midpoint}=await request('/applications/compensation',{description:job.description});
    if(Number.isSafeInteger(midpoint)&&midpoint>0)pay=String(midpoint);
   }catch{/* Use the profile fallback when extraction is unavailable. */}
  }
  const screening=screeningValues(profile);
  const common=['relocation','contactMethod','drugTest','relatives'];
  const needsDefault=key=>!common.includes(key)&&(key==='authorizedWithoutSponsorship'?(!saved.sponsorship||saved.sponsorship==='Default'):!Object.hasOwn(preferences,key)&&!['workArrangement','usPerson','citizenship','age18','highSchoolDiploma','workAuthorization','referral','hasReferral','compensation','hispanic','veteran','city','postalCode','transgender','location','residencyState','contractRole'].includes(key)&&(saved[key]===undefined||saved[key]==='Default'));
  const prefs=fixed.some(({key})=>needsDefault(key))?await request('/applications/preferences').catch(()=>{failed=true;return {};}):{};
  for(const {field,key} of fixed){
   let value=common.includes(key)?screening[key]:needsDefault(key)?prefs[key]:saved[key];
   if(['usPerson','citizenship','age18','highSchoolDiploma','workAuthorization'].includes(key)&&(value==null||value==='Default'))value='Yes';
   if(['usPerson','age18','highSchoolDiploma','workAuthorization'].includes(key)&&!['Yes','No'].includes(value))continue;
   if(['veteran','hispanic'].includes(key)&&(value==null||value==='Default'))value='No';
   if(key==='referral'||key==='hasReferral'){
    const referral=(saved.referral??'N/A').trim();
    value=key==='referral'||!referral?referral:/^(n\/?a|none|no|not applicable)$/i.test(referral)?'No':'Yes';
   }
   if(key==='workArrangement'){
    if(value==null||value==='Default')value='Remote';
    if(!['Remote','Hybrid','On-site'].includes(value))continue;
   }
   if(Object.hasOwn(preferences,key))value=preferences[key];
   if(key==='authorizedWithoutSponsorship'){
    const authorized=saved.workAuthorization==='Default'?'Yes':saved.workAuthorization??'Yes';
    const sponsor=needsDefault(key)?prefs.sponsorship:saved.sponsorship;
    if(!['Yes','No'].includes(authorized)||!['Yes','No'].includes(sponsor))continue;
    value=authorized==='Yes'&&sponsor==='No'?'Yes':'No';
   }
   if(key==='compensation')value=screeningKey(field.label)==='compensation'?screening.compensation:pay||screening.compensation;
   if(key==='contractRole'){
    try{value=await contractAnswer(field,profile,job,request);}catch{failed=true;continue;}
   }
   if(key==='residencyState')value=residencyStates.get(saved.residencyState);
   if(key==='city')value=profile.city;
   if(key==='postalCode')value=profile.postalCode;
   if(key==='location'&&(value===undefined||value==='Auto'))value=usLocation(profile.location);
   if(value)answers.push({id:field.id,label:field.label,key,value,...(key==='race'&&saved.hispanic==='No'&&['East Asian','South Asian','Southeast Asian','Asian'].includes(value)&&{nonHispanicAsian:true}),...(key==='city'&&{regions:cityRegions(profile.location,value)}),...(key==='residencyState'&&{regions:[saved.residencyState]})});
  }
 }
 if(open.length&&!job)failed=true;
 for(let i=0;job&&i<open.length;i+=8){
  const batch=open.slice(i,i+8);
  try{
   const data=await request('/applications/questions',{...job,profileId:profile.id,...(profile.browserScoped!==true&&{legacyProfile:true}),questions:batch.map(x=>x.q)});
   if(data.answers?.length!==batch.length)throw Error('Answer count changed.');
   batch.forEach(({field,q},index)=>{
    const value=data.answers[index]?.trim();
    if(value&&value.split(/\s+/).length>=(q.minimum||0)&&value.split(/\s+/).length<=q.limit&&value.length<=q.characters)answers.push({id:field.id,label:field.label,key:'draft',value});
    else failed=true;
   });
  }catch{failed=true;}
 }
 return {answers,failed};
}
