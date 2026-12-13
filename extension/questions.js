// Runs in the service worker. Only professional text prompts go to the model.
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
export const defaultContractNA='Maven Clinic';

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
export function category(label){
 const q=label.split(' — ')[0].toLowerCase().replace(/\s*\((?:required|optional|select one|mark all that apply|select all that apply)\)|\*/g,'').replace(/[.]/g,'').replace(/[-/]/g,' ').replace(/\s+/g,' ').trim();
 if(/^(?:(?:are you|do you identify as|do you consider yourself) (?:a |as )?)?hispanic(?: (?:or )?latin[oax])?(?: origin| ethnicity)?[? :]*$/.test(q))return 'hispanic';
 if(!/\b(email|phone|code|url|bonus|source|hear|relationship|agency)\b/.test(q)){
  if(/^(?:employee )?referrals?(?:['’]s)?(?: name)?[? :]*$|^(?:name of )?(?:the |your )?referrer(?:['’]s)?(?: name)?[? :]*$|\bwho referred you\b|\b(?:referred|referral|referrer)\b.*\b(?:name|who)\b|\bname\b.*\b(?:referred|referrer)\b/.test(q))return 'referral';
  if(/^(?:were you referred|have you been referred|do you have (?:an? )?(?:employee )?referral)\b/.test(q))return 'hasReferral';
 }
 if(/\b(?:salary|compensation|base pay|annual pay|pay expectations?)\b/.test(q)&&
    /\b(?:expect\w*|desired|target\w*|seeking|looking for|requirement\w*|requested)\b|^(?:annual |base )?(?:salary|compensation|base pay)[? :]*$/.test(q)&&
    !/\b(?:hour\w*|hr|week\w*|month\w*|daily|per day|total|ote|equity|bonus|commission|current\w*|past|previous|history|last|minimum|maximum|currency|cad|gbp|eur|inr|aud|nzd|jpy|sgd|chf|brl|mxn|canadian|canada|australian|agree|comfortable|acceptable|align\w*|within|confirm|negotiable|open to|does|is your|are you willing)\b|[£€₹]/.test(q.replace(/^what is your /,'')))return 'compensation';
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
export function prompt(field){
 const label=field.label;
 if(!field.required||!field.freeText||label.length<5||privatePrompt.test(label)||!(/\b(why|what|how|describe|explain|share|tell|experience|skills?|projects?|motivation|interest|background|additional information|anything else|example|qualifications?|accomplishment|achievements?)\b/i.test(label)))return null;
 if(/^(do|did|are|is|can|will|would|have|has|must) you\b/i.test(label)&&!/\b(explain|describe|elaborate)\b/i.test(label))return null;
 const range=label.match(/\b(\d{1,4})\s*(?:[-–—]|to)\s*(\d{1,4})\s*words?\b/i);
 const minimum=Number(range?.[1]||label.match(/(?:minimum(?: of)?|at least)\s+(\d+)\s*words?/i)?.[1]||0);
 const words=minimum&&!range?200:Number(label.match(/\b(\d{1,4})[ -]*words?\b/i)?.[1]||200);
 const chars=Number(label.match(/\b(\d{1,5})[ -]*characters?\b/i)?.[1]||4000);
 if(minimum>Math.min(200,words))return null;
 return {label,...(minimum&&{minimum}),limit:Math.min(200,words),characters:Math.min(4000,chars,field.maxLength>0?field.maxLength:4000)};
}
const companyKey=text=>text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
async function contractAnswer(field,profile,job,request){
 if(!job?.company||!field.freeText||privatePrompt.test(field.label))return '';
 const company=companyKey(job.company);
 const approved=profile.applicationAnswers?.contractNA??defaultContractNA;
 if(!company||!approved.split(';').some(name=>companyKey(name)===company))return '';
 // An ongoing or undated role at the named company needs review.
 if(profile.workHistory?.some(role=>companyKey(role.company||'')===company&&
   (!role.endDate?.trim()||/present|current|ongoing|now/i.test(role.endDate))))return '';
 const label=field.label.trim().replace(/\s+/g,' ');
 if(/\b(previously|ever|former|future|prior|past|salary|dates)\b/i.test(label))return '';
 const direct=label.match(/^are you currently employed by (.+?) in a contracted capacity\? if so,? please list (?:your )?current role[.?! *]*$/i);
 if(direct)return companyKey(direct[1])===company?'N/A':'';
 const result=await request('/applications/contract-question',{company:job.company,label});
 return result?.currentContractRole===true?'N/A':'';
}

export async function answersFor(fields,profile,job,request){
 const pending=fields.filter(f=>!f.kind&&f.status==='manual'&&!f.occupied);
 const fixed=[],open=[];
 for(const field of pending){
  const key=category(field.label);
  if(key)fixed.push({field,key});
  else {const q=prompt(field);if(q)open.push({field,q});}
 }
 const answers=[];
 let failed=false;
 if(fixed.length){
  const saved=profile.applicationAnswers||{};
  let pay;
  if(job?.description&&fixed.some(item=>item.key==='compensation')){
   try{
    const {midpoint}=await request('/applications/compensation',{description:job.description});
    if(Number.isSafeInteger(midpoint)&&midpoint>0)pay=String(midpoint);
   }catch{/* Use the profile fallback when extraction is unavailable. */}
  }
  const needsDefault=key=>!['referral','hasReferral','compensation','hispanic','veteran','city','transgender','location','residencyState','contractRole'].includes(key)&&(saved[key]===undefined||saved[key]==='Default');
  const prefs=fixed.some(({key})=>needsDefault(key))?await request('/applications/preferences').catch(()=>{failed=true;return {};}):{};
  for(const {field,key} of fixed){
   let value=needsDefault(key)?prefs[key]:saved[key];
   if(['veteran','hispanic'].includes(key)&&(value==null||value==='Default'))value='No';
   if(key==='referral'||key==='hasReferral'){
    const referral=(saved.referral??'N/A').trim();
    value=key==='referral'||!referral?referral:/^(n\/?a|none|no|not applicable)$/i.test(referral)?'No':'Yes';
   }
   if(key==='compensation')value=pay||saved.compensation;
   if(key==='contractRole'){
    try{value=await contractAnswer(field,profile,job,request);}catch{failed=true;continue;}
   }
   if(key==='residencyState')value=residencyStates.get(saved.residencyState);
   if(key==='city')value=profile.city;
   if(key==='location'&&(value===undefined||value==='Auto'))value=usLocation(profile.location);
   if(value)answers.push({id:field.id,label:field.label,key,value,...(key==='city'&&{regions:cityRegions(profile.location,value)}),...(key==='residencyState'&&{regions:[saved.residencyState]})});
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
