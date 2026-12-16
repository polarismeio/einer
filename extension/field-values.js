import {category,residencyStates} from './questions.js';
import {locationCountry,ongoing,parseDate} from './workday-values.js';
import {phoneParts, displayPhone} from './phone.js';

export function profileKind(field){
  if(field.kind)return field.kind;
  const key=field.label&&category(field.label);
  return ['workArrangement','city','postalCode','residencyState','usPerson','citizenship','age18','highSchoolDiploma','workAuthorization','compensation'].includes(key)?key:'';
}

function addressRegion(profile){
  const [,region='']=(profile.location||'').split(',').map(part=>part.trim());
  if(residencyStates.has(region.toUpperCase()))return region.toUpperCase();
  return [...residencyStates.values()].find(name=>name.toLowerCase()===region.toLowerCase())||
    residencyStates.get(profile.applicationAnswers?.residencyState)||'';
}

export const websiteLabel=label=>/^(?:(?:your|personal) )?website(?: url| link)?(?:\s*\((?:optional|required)\))?[\s*:]*$/i.test(label?.trim());

export function websiteValue(profile,label,fields){
  if(profile.website?.trim())return profile.website.trim();
  if(!fields||!websiteLabel(label))return '';
  if(fields.some(f=>f.kind==='linkedinUrl'||/^(?:(?:your|personal) )?linked\s?in(?: profile)?(?: url| link)?(?:\s*\((?:optional|required)\))?[\s*:]*$/i.test(f.label?.trim())))return '';
  // Hosted forms use one shared value for Website and Portfolio. Avoid copying a
  // social profile into a separate portfolio control.
  if(fields.filter(f=>f.kind==='website').length>1)return '';
  return profile.linkedinUrl?.trim()||'';
}

export function fieldValue(profile = {}, field, fields) {
  const fullName = (profile.name || profile.linkedin?.fullName || '').trim(), parts = fullName.split(/\s+/), phone = phoneParts(profile);
  const entry = (profile.education || [])[field.educationIndex || 0] || {};
  const countryName = phone.phoneCountry ? new Intl.DisplayNames(['en'], {type:'region'}).of(phone.phoneCountry) : '';
  const answers=profile.applicationAnswers||{};
  const values = {countryName:field.kind==='countryName'?locationCountry(profile.location||''):'',addressLine:profile.addressLine||'',stateProvince:field.kind==='stateProvince'?addressRegion(profile):'',
    workArrangement:answers.workArrangement??'Remote',usPerson:answers.usPerson??'Yes',citizenship:answers.citizenship??'Yes',age18:answers.age18??'Yes',highSchoolDiploma:answers.highSchoolDiploma??'Yes',workAuthorization:answers.workAuthorization??'Yes',
    compensation:answers.compensation||'',residencyState:residencyStates.get(profile.applicationAnswers?.residencyState),city:profile.city || '',postalCode:profile.postalCode || '',fullName, firstName:parts[0] || '', lastName:parts.slice(1).join(' '), email:profile.email || '',
    phone:field.splitPhone ? (phone.phone.startsWith('+') ? '' : phone.phone) : displayPhone(profile),
    phoneCountry:countryName ? `${countryName} (${phone.phoneCountryCode})` : phone.phoneCountryCode,
    workSample:profile.github||profile.website||'',linkedinUrl:profile.linkedinUrl || '', location:profile.location || '', website:field.kind==='website'?websiteValue(profile,field.label,fields):'', github:profile.github || '',
    institution:entry.institution || '', degree:entry.degree || '', discipline:entry.fieldOfStudy || '', gpa:entry.gpa || ''};
  return {value:values[profileKind(field)] || '', country:phone.phoneCountry, code:phone.phoneCountryCode, institution:entry.institution || ''};
}

export function buildValues(profile,fields){
  const values={};
  for(const field of fields)if(field.automatic)values[field.kind+':'+field.educationIndex]=fieldValue(profile,field,fields);
  for(let index=0;index<Math.min(20,profile.education?.length||0);index++){
    for(const kind of ['institution','degree','discipline','gpa'])values[kind+':'+index]=fieldValue(profile,{kind,educationIndex:index});
  }
  return values;
}

// Workable's date pickers require both month and year. Leave partial dates alone.
export function workableHistory(profile){
  const dates=entry=>({start_date:parseDate(entry.startDate||''),end_date:parseDate(entry.endDate||'')});
  return {
    education:(profile.education||[]).map(entry=>({
      school:entry.institution,field_of_study:entry.fieldOfStudy,degree:entry.degree,...dates(entry)
    })),
    experience:(profile.workHistory||[]).map(entry=>({
      title:entry.title,company:entry.company,summary:entry.description,current:ongoing(entry.endDate),...dates(entry)
    }))
  };
}
