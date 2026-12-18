import './application-options.js';
import {matchQuestions,rememberQuestions,screeningCandidate} from './question-engine.js';
import {reversedQuestion,screeningValues} from './workday-screening.js';
import {letterField,letterPrompt} from './letter.js';
import {parseDate} from './workday-values.js';
import {profileGeography,zoneAnswer,zoneLabel} from './profile-timezone.js';
import {phoneParts} from './phone.js';
import {fieldValue,websiteLabel,websiteValue} from './field-values.js';
import {answersFor,category,prompt,screeningPreference,usLocation} from './questions.js';
import {applicationRequest,backendConnection,recoverPostingText} from './backend.js';

const aliases=new Map(Object.entries({
 'first name':'firstName','given name':'firstName','last name':'lastName',surname:'lastName','family name':'lastName',
 name:'fullName','full name':'fullName','your name':'fullName',email:'email','email address':'email','e-mail':'email',
 phone:'phone','phone number':'phone','mobile phone':'phone',
 github:'github','github url':'github',website:'website','personal website':'website',city:'city',location:'location',
 'current city':'city','zip code':'postalCode','postal code':'postalCode','street address':'addressLine',
 'school or university':'institution','university':'institution','school':'institution','degree':'degree',
 'field of study':'discipline','major':'discipline','gpa':'gpa','country':'countryName','country of residence':'countryName',
 'state / province':'stateProvince','state or province':'stateProvince','address line 1':'addressLine',
 'work arrangement':'workArrangement','preferred work arrangement':'workArrangement',
 'english proficiency':'englishLevel',language:'language','reading proficiency':'languageRead',
 'writing proficiency':'languageWrite','speaking proficiency':'languageSpeak'
}));
const normalize=s=>s.replace(/\s*\*+\s*required\s*$/i,'').trim().toLowerCase().replace(/^[\s*:]+|[\s*:.]+$/g,'').replace(/(?:\s*[*:]|\s*\(required\))+$/g,'').trim();
// Applicant links come from the selected profile, including on per-question retries.
const linkedinLabel=label=>/^(?:(?:your|personal) )?linked\s?in(?: profile)?(?: url| link)?(?: \((?:optional|required)\))?$/i.test(normalize(label));
const privateField=/password|\b(pin|otp|ssn|pay|age|dob|tax|eeo|sms)\b|confidential|verification|captcha|social security|birth|gender|disab|race\b|ethnic|pronoun|religio|health|medical|sexual|veteran|military|marital|visa|sponsor|citizen|authori[sz]|immigra|salary|compensation|legal|residen|criminal|clearance|consent|attest|agree|acknowledg|privacy|opt.in|signature|certify|marketing|subscribe|newsletter|payment|passport|@|https?:\/\//i;
const contactPattern=/\b(?:e[- ]?mail|phone|mobile|cell|telephone|tel)\b/i;
const thirdParty=/\b(?:referr?\w*|emergency|manager|supervisor|recruiter|relative|parent|friend|third party|spouse|guardian|employer|alternate|secondary|sign in|login|newsletter|subscribe)\b/i;
function contactKind(label){
 label=label.replace(/\s*\(optional\)$/,'');
 if(/^(?:(?:your|primary|personal|candidate|applicant|confirm) )*e[- ]?mail(?: (?:address|id))?$/.test(label))return 'email';
 if(/^(?:(?:your|primary|personal|candidate|applicant|contact) )*(?:phone|mobile(?: phone)?|cell(?: phone)?|telephone|tel|contact)(?: (?:number|no|num))?$/.test(label)&&label!=='contact')return 'phone';
 return '';
}
function contactValue(field,profile,key){
 const context=[field.label,field.section,field.help].join(' ');
 if(field.options.length||thirdParty.test(context+' '+field.placeholder)||privateField.test(context))return null;
 if(field.type!=='text'&&field.type!==(key==='email'?'email':'tel'))return null;
 if(field.type==='text'&&!(key==='email'?/\be[- ]?mail\b/i:/\b(?:phone|mobile|cell|telephone|tel|contact (?:number|no))\b/i).test(context))return null;
 const part=fieldValue(profile,{kind:key,splitPhone:key==='phone'&&(field.dialCode!==undefined||field.limit===10&&profile.phoneCountryCode==='+1')});
 if(key==='phone'&&field.dialCode&&field.dialCode!==part.code)return null;
 return part.value?[part.value]:null;
}
function chronologicalHistory(profile,limit){
 const roles=(profile.workHistory||[]).map(role=>({role,start:parseDate(role.startDate||'')}));
 if(!roles.length||roles.some(({role,start})=>!start||!role.title||!role.company))return null;
 const date=d=>d.year+(d.month||'00');
 roles.sort((a,b)=>date(a.start).localeCompare(date(b.start)));
 const value=roles.map(({role:r})=>[
  r.title+' at '+r.company+' ('+[r.startDate,r.endDate].filter(Boolean).join(' – ')+')',r.description
 ].filter(Boolean).join('\n')).join('\n\n');
 return value.length<=limit?value:null;
}
// Apply can accept a standalone applicant privacy notice. Never infer
// permission for unrelated uses of the application or a bundled agreement.
function applicationPrivacy(field,label){
 if(field.type!=='checkbox'||field.options.length!==1||normalize(field.options[0])!==label)return false;
 const context=[label,field.section,field.help].join(' ');
 if(/marketing|newsletter|subscribe|advertis|promot|alerts?|talent (?:pool|community)|future|other (?:roles?|positions?)|third.part|share (?:my|your)|terms|cookies?|sms|certify|optional|\bnot\b|opt.out/i.test(context))return false;
 if(/^(?:i )?(?:agree to|accept|acknowledge) (?:the |your |our )?(?:(?:candidate|applicant|recruitment) )?privacy (?:policy|notice|statement)$/.test(label))return true;
 return /^i agree that [\p{L}\p{N} .’'-]{1,65} (?:stores?|processes?|uses?) my application for (?:its |the )?(?:hiring|recruitment) (?:in the way that the privacy notice describes|as described in (?:the |its )?privacy (?:policy|notice))$/u.test(label);
}
// The requested deliverable is a recording. Keep the script separate from its URL.
function demoScript(field){
 if(!['text','url','textarea'].includes(field.type)||field.options.length)return '';
 const context=[field.label,field.help,field.section].join(' ');
 if(privateField.test(context)||!/\b(?:loom|youtube|video|screencast|screen recording)\b/i.test(context)||
    !/\b(?:links?|url|share|record|upload)\b/i.test(context)||
    !/\b(?:built|build|projects?|demo|created|developed|shipped)\b/i.test(context))return '';
 return 'Describe a project you built in a short spoken walkthrough. What does it do, how does it work, and which parts did you personally build? Use only documented contributions. Write the narration only.';
}

export function resolveField(field,profile,custom,geography={},formFields=[field]){
 const label=normalize(field.label), saved=profile.applicationAnswers||{};
 if(applicationPrivacy(field,label))return field.options;
 if(zoneLabel.test(label))return zoneAnswer(geography.zone,field);
 if(/\bwhatsapp\b/i.test(label)){
  if(!custom||!['tel','text'].includes(field.type)||field.options.length||
     !/^(?:your )?whatsapp(?: (?:phone |mobile )?(?:number|no))?(?: \(?with country code\)?)?$/.test(label))return null;
  const context=[label,field.section,field.help,field.placeholder].join(' ');
  if(thirdParty.test(context)||privateField.test(context))return null;
  const {phone,phoneCountryCode}=phoneParts(profile);
  if(!phone||!/^[+\d ().-]+$/.test(phone))return null;
  const full=(phone.startsWith('+')?phone:phoneCountryCode+phone).replace(/[ ().-]/g,'');
  return /^\+[1-9]\d{6,14}$/.test(full)?[full]:null;
 }
 if(linkedinLabel(label)){
  if(!custom||!['text','url','textarea'].includes(field.type)||field.options.length||
     thirdParty.test([field.section,field.help].join(' ')))return null;
  const url=profile.linkedinUrl?.trim();
  return url?[url]:null;
 }
 const contact=contactKind(label);
 if(contact)return custom?contactValue(field,profile,contact):null;
 const kind=aliases.get(label);
 const key=category(label);
 if(!key&&reversedQuestion(label)&&/relocat|mov(?:e|ing)|contact|sponsor|citizen|drug (?:screen|test)|eligib|authori[zs]/.test(label))return null;
 let value;
 if(/consent|signature|agree|attest|certify|privacy|password|captcha|verification/i.test(field.label+' '+field.help))return null;
 const own=custom&&['text','url','textarea'].includes(field.type)&&!thirdParty.test(label+' '+field.section);
 if(own&&!field.options.length&&websiteLabel(label)){
  const site=websiteValue(profile,label,formFields);
  return site?[site]:null;
 }
 if(own&&!privateField.test(label+' '+field.help)&&/\b(?:best link|work sample|portfolio|link to (?:your|show))\b/.test(label)&&
    /\b(?:work|portfolio|github|demo)\b/i.test(label+' '+field.help)&&!/(?:linkedin|reference|employer|company website)/i.test(label)){
  value=profile.website||profile.github;
  return value?[value]:null;
 }else if(own&&field.type==='textarea'&&/\b(?:experience|work history|employment history)\b/.test(label)&&
    /\bchronological order\b/.test(label)&&!/(?:reverse|recent first)/.test(label)&&!privateField.test(label+' '+field.help)){
  value=chronologicalHistory(profile,field.limit);
 }else if(own&&/^(?:where are you (?:currently )?based|(?:your |current )?location)\??\s*\(?(?:country\s*[/,]\s*city|city\s*[/,]\s*country)?\)?\??$/i.test(label)){
  value=profile.location||profile.city;
 }else if(own&&/\b(?:share|provide|link|url)\b/.test(label)&&/\bgithub\b/.test(label)&&/\blinkedin\b/.test(label)&&/\bor\b/.test(label)){
  value=profile.github||profile.linkedinUrl||profile.website;
 }else if(custom&&['availability','currency'].includes(key)){
  value=screeningPreference(label).value;
 }else if(custom&&key==='location'){
  value=['Yes','No'].includes(saved.location)?saved.location:usLocation(profile.location);
 }else if(custom&&key==='authorizedWithoutSponsorship'&&['Yes','No'].includes(saved.workAuthorization)&&['Yes','No'].includes(saved.sponsorship)){
  value=saved.workAuthorization==='Yes'&&saved.sponsorship==='No'?'Yes':'No';
 }else if(custom&&['city','residencyState','postalCode'].includes(key)){
  value=fieldValue(profile,{kind:key}).value;
 }else if(custom&&kind){
  if(['institution','degree','discipline','gpa'].includes(kind)&&profile.education?.length!==1)return null;
  if(kind==='countryName'){
   value=fieldValue(profile,{kind}).value||geography.country;
   if(value==='United States'&&field.options.length){
    const matches=field.options.filter(o=>/^(?:united states(?: of america)?|us|usa)$/.test(normalize(o).replaceAll('.','')));
    return matches.length===1?matches:null;
   }
  }else if(kind==='englishLevel'){
   if((saved.language||'English')==='English'&&saved.languageFluent!==false)value='Fluent';
  }else if(kind.startsWith('language'))value=saved[kind]??(kind==='language'?'English':'Fluent');
  else value=fieldValue(profile,{kind}).value;
 }else if(custom&&['relocation','contactMethod','drugTest','relatives','compensation'].includes(key)){
  value=screeningValues(profile)[key];
 }else if(custom&&key&&Object.hasOwn(saved,key)&&['workAuthorization','workArrangement','sponsorship','age18','citizenship','usPerson','highSchoolDiploma','referral'].includes(key)){
  value=saved[key];
 }
 if(custom&&field.type==='checkbox'&&/^i am fluent in this language[.]?$/.test(label)){
  return saved.languageFluent===true?[field.options[0]]:null;
 }
 if(typeof value==='string'&&value&&value!=='Default'){
  return optionValues(field,key,value);
 }
 const context=[field.label,field.section,field.placeholder,field.help,...field.options].join(' ');
 if(key||kind||field.type==='url'||privateField.test(context))return null;
 if((['tel','email'].includes(field.type)||contactPattern.test(field.label))&&(!custom||thirdParty.test(context)))return null;
 return 'ask';
}

function optionValues(field,key,value){
 if(!field.options.length)return [value];
 const match=globalThis.einerApplicationOption(key,field.options,option=>option,value);
 return match?[match]:null;
}

// Limit the shared pipeline to applicant screening controls. Retain platform
// handlers for files, contact details, consents and multi-select disclosures.
const sharedKeys=new Set(['relocation','contactMethod','drugTest','relatives','workAuthorization',
 'authorizedWithoutSponsorship','sponsorship','age18','highSchoolDiploma','workArrangement',
 'compensation','referral','hasReferral','citizenship','usPerson','residencyState','city','location',
 'availability','currency','contractRole']);
const profileControl=field=>['select','radio','text','number','combobox'].includes(field.type)&&
 !/consent|signature|agree|attest|certify|privacy|password|captcha|verification|marketing|subscribe|emergency|reference contact/i.test([field.label,field.help,field.section].join(' '));

// The model returns data only. Bind every action to the original tab, frame and field snapshot.
export async function fillRemaining({tabId,documentId,url,profile,job,parentJob=false,custom=false,check,progress,onFields,prepareResume,getResumeTask,single,request=applicationRequest}){
 const session=await backendConnection();
 const frame={tabId,documentIds:[documentId]};
 const files=['resume-controls.js','form-controls.js',...(custom||single?['job-description.js']:[])];
 await chrome.scripting.executeScript({target:frame,files});
 let revision=null;
 const call=async(method,...args)=>{
  await check();
  if(!session?.token||(await backendConnection())?.token!==session.token)throw Error('Session changed. Press Apply again.');
  const [result]=await chrome.scripting.executeScript({target:frame,func:async(url,method,args,revision)=>{
   if(location.href!==url||location.protocol!=='https:')return null;
   if(revision!==null&&revision!==globalThis.einerControls.revision())return 'stopped';
   if(method==='job'){
    try{return args[0]?await globalThis.einerJobDescription.loadApplication():globalThis.einerJobDescription.capture();}catch{return false;}
   }
   return globalThis.einerControls[method](...args);
  },args:[url,method,args,revision]});
  if(result?.result==='stopped')throw Error('Filling stopped. Review your application.');
  if(result?.result==null)throw Error('Open one application form on a secure career page and press Apply again.');
  return result.result;
 };
 revision=await call('revision');
 if((custom||single)&&!job){
  job=await call('job',true);
  if(!job){
   try{job=await recoverPostingText(frame,url,progress);}
   catch(error){
    if(error.message.includes('posting changed'))throw error;
    // Keep local profile filling available when the posting is unavailable.
   }
   await call('revision');
  }
 }
 const description=(job?.description||'').slice(0,20000);
 const source=new URL(parentJob?job.url:url);
 const posting=(custom||single)&&job?{...job,url:source.origin+source.pathname}:null;
 const owner={profileId:profile.id,...(profile.browserScoped!==true&&{legacyProfile:true})};
 let geography;
 const attempted=new Set(),localMisses=new Map();
 const reviewed=new Set(),mapping=new Map(),reasons=new Map(),resolved=new Map(),unavailable=new Set();
 const stats={local:0,sent:0,checked:0,returned:0,applied:0};
 let measured=true;
 let filled=0, failed=false, settled=false, limited=false;
 const scripts=new Map(),learned=new Map();
 const verified=new Set(),missingProjects=new Set();
 let draft,confirmed=false,retryId=single?.id;
 const write=async(field,values)=>{
  if(single)draft=values.join(', ');
  const city=field.locationPicker?{city:profile.city||'',country:geography?.country,codes:geography?.countryCodes}:null;
  return call('fill',custom,field,values,Boolean(single||onFields),city);
 };
 let formFields;
 const scan=async(final=false)=>{
  const inventory=await call('scan',custom,Boolean(onFields||single));
  formFields=inventory;
  if(single){
   confirmed=false;
   let target=inventory.find(f=>f.id===retryId&&f.label===single.label);
   // A résumé import or validation can replace the input node. Rebind only
   // before writing, when the same applicant link was and remains unique.
   if(!target&&!draft&&custom&&single.uniqueLinkedIn&&!inventory.some(f=>f.id===retryId)){
    const links=inventory.filter(f=>linkedinLabel(f.label));
    if(links.length===1&&links[0].label===single.label&&(links[0].occupied||links[0].type===single.type)){
     target=links[0];
     retryId=target.id;
    }
   }
   if(!target||target.occupied||target.type!==single.type){
    if(!draft)throw Error(target?.occupied?'This field already has an answer. Check the page.':'The field changed. Press Apply to scan again.');
    confirmed=Boolean(target?.occupied&&target.valid&&target.matches&&verified.has(retryId));
    return [];
   }
   return [target];
  }
  const links=inventory.filter(f=>linkedinLabel(f.label));
  onFields?.(inventory.map(({id,label,type,required,occupied,valid,matches})=>({
   id,label,required,...(!occupied&&final&&reasons.has(id)&&{message:reasons.get(id)}),...(!occupied&&scripts.get(id)?.label===label&&{script:scripts.get(id).text}),...(!occupied&&{retry:{id,label,type,...(links.length===1&&links[0].id===id&&{uniqueLinkedIn:true})}}),status:occupied?(valid?(verified.has(id)&&matches?'filled':'existing'):'failed'):final?'failed':'pending'
  })));
  return inventory.filter(field=>!field.occupied||final&&field.required&&!field.valid);
 };
 // Resume parsers may replace or populate controls before the first answer pass.
 if(posting&&prepareResume)await prepareResume(posting,await call('discoverResume'));
 // Bound runaway forms that keep replacing controls. Process long forms in
 // batches until there are no new eligible fields, then check delayed updates.
 for(let pass=0;pass<24;pass++){
  const fields=await scan();
  const pending=[],local=[],letters=[],screening=[];
  for(const field of fields){
   if(attempted.has(field.id))continue;
   const miss=localMisses.get(field.id);
   if(miss&&miss.snapshot!==JSON.stringify(field))localMisses.delete(field.id);
   const label=normalize(field.label);
   if(letterField(field)){
    if(job)letters.push({field,q:letterPrompt(field)});
    continue;
   }
   if(!geography&&(field.locationPicker||zoneLabel.test(label)||(custom||single)&&aliases.get(label)==='countryName')){
    try{geography=profileGeography(profile,(await import('./cities.js')).default);}catch{geography={};}
   }
   if((single||onFields)&&demoScript(field)){
    pending.push(field);
    continue;
   }
   const answer=localMisses.has(field.id)?'ask':resolveField(field,profile,custom||Boolean(single),geography,formFields);
   if(Array.isArray(answer))local.push([field,answer]);
   else if((custom||single)&&!localMisses.has(field.id)&&profileControl(field)&&
      (sharedKeys.has(category(label))||!category(label)&&screeningCandidate(field))){
    screening.push(field);
   }else if(answer==='ask')pending.push(field);
  }
  if(screening.length){
   const questions=screening.filter(f=>!reviewed.has(f.label)).map(f=>({...f,status:'manual'}));
   const unresolved=questions.filter(f=>!category(f.label));
   if(unresolved.length){
    await progress('Matching questions to saved answers…');
    await call('revision');
    const result=await matchQuestions(unresolved,profile,job,request);
    for(const label of result.failures)unavailable.add(label);
    for(const [label,key] of result.mapping)if(sharedKeys.has(key))mapping.set(label,key);
   }
   const known=questions.filter(f=>sharedKeys.has(category(f.label)||mapping.get(f.label)));
   const result=await answersFor(known,profile,job,request,mapping);
   if(result.failed)failed=true;
   for(const f of questions)reviewed.add(f.label);
   for(const answer of result.answers)resolved.set(answer.label,answer);
   for(const field of screening){
    const answer=resolved.get(field.label);
    const values=answer&&optionValues(field,answer.key,answer.value);
    if(values)local.push([field,values,answer]);
    else if(answer)reasons.set(field.id,'No unique option matches the saved answer.');
    else if(category(field.label)||mapping.has(field.label))reasons.set(field.id,'Check the saved answer in Profile.');
    else if(unavailable.has(field.label))reasons.set(field.id,'Astra could not classify this question. Retry Apply.');
    else reasons.set(field.id,'Could not match this wording to a saved answer.');
   }
  }
  // Draft letters after the rest of the page has settled and the resume is ready.
  if(local.length||pending.length)letters.length=0;
  if(!local.length&&!pending.length&&!letters.length){
   if(settled)break;
   settled=true;
   await new Promise(resolve=>setTimeout(resolve,650));
   continue;
  }
  settled=false;
  if(pass===23){limited=true;break;}
  // Collect every batch for this snapshot before changing any controls.
  const plans=[];
  const drafts=[],ordinary=[];
  for(const field of pending){
   const script=(single||onFields)&&demoScript(field);
   if(script){
    if(posting||job)drafts.push({field,q:{label:script,limit:120,characters:1000}});
    else ordinary.push(field);
    continue;
   }
   const narrative=field.type==='textarea'||field.type==='text'&&/^(?:why |(?:please )?(?:tell|describe|explain) )/i.test(field.label);
   const q=(posting||job)&&narrative&&prompt({...field,freeText:true,draftOptional:true,maxLength:field.limit});
   if(q)drafts.push({field,q});
   else ordinary.push(field);
  }
  for(const group of [drafts,ordinary,letters]){
   for(let offset=0;offset<group.length;offset+=8){
    await call('revision');
    const slice=group.slice(offset,offset+8);
    const batch=group!==ordinary?slice.map(x=>x.field):slice;
    await progress('Preparing answers for '+batch.length+' field'+(batch.length===1?'':'s')+' with Astra…');
    let result;
    try{
     if(group!==ordinary){
      const resumeTaskId=await getResumeTask?.();
      await call('revision');
      const {answers}=await request('/applications/questions',{...(posting||job),...owner,...(resumeTaskId&&{resumeTaskId}),questions:slice.map(x=>x.q)});
      if(!Array.isArray(answers)||answers.length!==batch.length)throw Error('Invalid draft response');
      const items=[];
      slice.forEach(({field,q},i)=>{
       const value=typeof answers[i]==='string'?answers[i].trim():'';
       const count=value.split(/\s+/).length;
       if(value&&count>=(q.minimum||0)&&count<=q.limit&&value.length<=q.characters)items.push({id:field.id,values:[value]});
      });
      result={items,aiFields:batch.length};
     }else{
      result=await request('/applications/form-answers',{...owner,description,fields:batch.map(({dialCode,...info})=>{
       const script=(single||onFields)&&demoScript(info);
       return script?{...info,label:script,type:'text',placeholder:'',section:'',help:'',limit:1000}:info;
      })});
     }
     if(!Array.isArray(result?.items))throw Error('Invalid form response');
     stats.sent+=batch.length;
     if(Number.isInteger(result.aiFields)&&result.aiFields>=0&&result.aiFields<=batch.length)stats.checked+=result.aiFields;
     else measured=false;
     for(const field of batch)plans.push([field,{items:result.items,checked:result.aiFields===batch.length}]);
    }catch{
     failed=true;
     for(const field of batch)attempted.add(field.id);
    }
   }
  }
  if(parentJob)await check();
  else if(posting){
   const live=await call('job');
   if(!live||['company','title','description'].some(key=>live[key]!==posting[key]))throw Error('Job posting changed. Press Apply again.');
  }
  await progress('Filling prepared answers…');
  if(local.length){
   for(const [field,values,answer] of local){
    if(await write(field,values)){
     attempted.add(field.id);verified.add(field.id);filled++;stats.local++;
     if(answer)learned.set(field.id,answer);
    }else{
     reasons.set(field.id,'The page did not retain this answer.');
     // A previous choice can replace a control or change its options. Only
     // retry local lookups the AI endpoint can resolve without personal data.
     const name=normalize(field.label);
     const lookup=contactKind(name)||aliases.get(name);
     const context=[field.label,field.placeholder,field.section,field.help,...field.options].join(' ');
     if(['phone','email','language','languageSpeak','languageRead','languageWrite','workArrangement'].includes(lookup)&&
       !privateField.test(context)&&!thirdParty.test(context))localMisses.set(field.id,{lookup,snapshot:JSON.stringify(field)});
     else attempted.add(field.id);
    }
   }
  }
  for(const [field,result] of plans){
   attempted.add(field.id);
   const answers=result.items.filter(item=>item.id===field.id);
   if(answers.length!==1){
    if(result.checked&&/\b(projects?|accomplishments?|achievements?|built|stack|technologies|technical skills|failure)\b/i.test(field.label))
     missingProjects.add(field.id);
    continue;
   }
   let values=answers[0].values;
   if(!Array.isArray(values)||!values.length||!values.every(v=>typeof v==='string'))continue;
   if((single||onFields)&&demoScript(field)){
    const text=values[0].trim();
    if(values.length!==1||!text||text.length>1000||text.split(/\s+/).length>120||
       /https?:\/\/|www\.|youtu\.be|youtube\.com|loom\.com|^\$/i.test(text))continue;
    scripts.set(field.id,{label:field.label,text});
    if(single)draft=text;
    stats.returned++;
    continue;
   }
   stats.returned++;
   if(localMisses.has(field.id)&&values[0]!=='$'+localMisses.get(field.id).lookup)continue;
   if(values.length===1&&['$phone','$email'].includes(values[0])){
    if(!custom&&!single)continue;
    values=contactValue(field,profile,values[0].slice(1));
    if(!values)continue;
   }else if(['tel','email'].includes(field.type)||field.type==='text'&&contactPattern.test(field.label))continue;
   else if(values.length===1&&values[0].startsWith('$')){
    const key=values[0].slice(1);
    if(!['language','languageSpeak','languageRead','languageWrite','workArrangement'].includes(key))continue;
    const saved=profile.applicationAnswers?.[key];
    if(!saved||saved==='Default')continue;
    values=field.options.length?field.options.filter(o=>normalize(o)===normalize(saved)):[saved];
    if(values.length!==1)continue;
   }
   if(await write(field,values)){verified.add(field.id);filled++;stats.applied++;}
  }
 }
 const remaining=await scan(true);
 await rememberQuestions(mapping,formFields.filter(f=>f.occupied&&f.valid&&f.matches&&learned.get(f.id)?.label===f.label).map(f=>learned.get(f.id)));
 const required=remaining.filter(f=>f.required).map(f=>f.label);
 const notes=[];
 if(stats.local)notes.push('Profile filled '+stats.local+'.');
 if(stats.sent){
  if(measured&&stats.checked===0)notes.push('Astra skipped all '+stats.sent+' fields before AI review.');
  else{
   notes.push((measured?'AI checked '+stats.checked:'Astra received '+stats.sent)+
    ' · '+stats.returned+' answered · '+stats.applied+' applied.');
   if(measured&&stats.sent>stats.checked)notes.push('Astra filtered '+(stats.sent-stats.checked)+'.');
  }
 }
 if(unavailable.size)notes.push('Some questions could not reach Astra. Retry Apply.');
 if(mapping.size)notes.push('Matched '+mapping.size+' question'+(mapping.size===1?'':'s')+' to Profile.');
 else if(!stats.sent&&!failed&&custom&&!reviewed.size)notes.push('No eligible fields left for AI.');
 if(scripts.size)notes.push('Review the video script and add the recording link manually.');
 if(remaining.some(field=>missingProjects.has(field.id)))
  notes.push('No verified project answer returned. Complete the project question on the application.');
 if(remaining.some(letterField))notes.push('Check the cover letter. A verified 100–150 word draft was unavailable.');
 if(limited)notes.push('More fields remain. Press Apply to continue.');
 if(failed)notes.push('Astra request failed. Retry Apply.');
 const summary=notes.join(' ');
 return {filled,remaining,failed,stats,summary,draft,script:single&&scripts.get(retryId)?.text,confirmed,retryId,message:summary+
  (required.length?' '+required.length+' required field'+(required.length===1?' needs':'s need')+' review.':'')+
  ' Review the form and attachments before submitting.'};
}
