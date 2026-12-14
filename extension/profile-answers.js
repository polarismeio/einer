import {residencyStates,contractScope,serializeContractScope} from './questions.js';
import {applicationRequest} from './backend.js';

const binary=['Yes','No'];
const levels=['Fluent','Advanced','Intermediate','Basic','Native'];
const screeningDefaults={relocation:'No',smsNotifications:'Yes',employmentFallback:'No',contactMethod:'Email',drugTest:'Yes',relatives:''};
const fields=[
 ['languageRead','Reading proficiency',levels],
 ['languageSpeak','Speaking proficiency',levels],
 ['languageWrite','Writing proficiency',levels],
 ['usPerson','U.S. person (export controls)',binary],
 ['citizenship','U.S. citizen',binary],
 ['age18','Are you 18 years of age or older?',binary],
 ['highSchoolDiploma','Do you have a high school diploma or GED?',binary],
 ['workAuthorization','Are you legally authorized to work in the United States?',binary],
 ['sponsorship','Require employment sponsorship',binary],
 ['location','Currently in the United States',['Auto',...binary]],
 ['workArrangement','Work arrangement',['Remote','Hybrid','On-site']],
 ['residencyState','State of permanent residence',[...residencyStates.keys()]],
 ['contactMethod','Preferred contact method',['Email','Phone','SMS']],
 ['relocation','Willing to relocate',binary],
 ['smsNotifications','Receive recruiting SMS notifications',binary],
 ['drugTest','Willing to take a required drug test',binary],
 ['relatives','Relatives at the employer',binary],
 ['employmentFallback','Prior employment if absent from work history',['No']],
 ['gender','Gender identity',['Man','Woman','Non-binary','Decline']],
 ['hispanic','Are you Hispanic/Latino?',[...binary,'Decline']],
 ['race','Race or ethnicity',['East Asian','South Asian','Southeast Asian','Asian','Black or African American','Hispanic or Latino','White','Middle Eastern or North African','American Indian or Alaska Native','Native Hawaiian or Other Pacific Islander','Two or more races','Decline']],
 ['orientation','Sexual orientation',['Decline','Straight','Gay','Lesbian','Bisexual','Asexual','Pansexual','Queer']],
 ['transgender','Identify as transgender',[...binary,'Decline']],
 ['disability','Disability',[...binary,'Decline']],
 ['veteran','Veteran or active service member',[...binary,'Decline']]
];
const display=value=>({Auto:'Use profile location',Decline:'Prefer not to answer','':'Leave blank'})[value]??value;
export function setupAnswers(container){
 const selects=new Map();
 for(const [key,title,choices] of fields){
  const label=document.createElement('label'),select=document.createElement('select');
  select.id='answer-'+key;
  label.htmlFor=select.id;label.className='field';label.textContent=title;
  const initial=screeningDefaults[key]??(choices===levels?'Fluent':key==='workArrangement'?'Remote':['usPerson','citizenship','age18','highSchoolDiploma','workAuthorization'].includes(key)?'Yes':['hispanic','veteran'].includes(key)?'No':key==='location'?'Auto':['transgender','residencyState'].includes(key)?'':'Default');
  const values=new Set([initial,'',...choices]);
  for(const value of values){
   const caption=key==='residencyState'&&value?residencyStates.get(value):display(value);
   select.add(new Option(value==='Default'?'Loading default…':caption,value,value===initial,value===initial));
  }
  selects.set(key,select);
  container.append(label,select);
 }
 const language=document.getElementById('answer-language');
 const fluent=document.getElementById('answer-languageFluent');
 const referral=document.getElementById('answer-referral');
 const compensation=document.getElementById('answer-compensation');
 const contracts=document.getElementById('contract-na');
 const mode=document.getElementById('contract-mode');
 const showList=()=>{document.getElementById('contract-list').hidden=mode.value!=='custom';};
 mode.onchange=showList;
 let revision=0,pending;
 const unresolved=()=>[...selects.values()].filter(select=>select.value==='Default');
 async function resolveDefaults(version){
  try{
   const prefs=await applicationRequest('/applications/preferences');
   if(version!==revision)return;
   for(const [key,select] of selects){
    // A manual edit, including Leave blank, wins over a slow response.
    if(select.value!=='Default')continue;
    const value=prefs[key]??'';
    if(value!=='Default'&&[...select.options].some(option=>option.value===value))select.value=value;
   }
  }catch{
   // Saving retries unresolved choices without changing completed fields.
  }
  if(version===revision)for(const select of unresolved())select.options[0].textContent='Default unavailable';
 }
 return {
  reset(){revision++;pending=null;},
  load(profile={}){
   const version=++revision;
   language.value=profile.applicationAnswers?.language??'English';
   fluent.checked=profile.applicationAnswers?.languageFluent??true;
   referral.value=profile.applicationAnswers?.referral??'N/A';
   compensation.value=profile.applicationAnswers?.compensation??'';
   const scope=contractScope(profile);
   mode.value=!scope?'':scope.toLowerCase()==='all companies'?'All companies':'custom';
   contracts.value=mode.value==='custom'?scope:'';
   showList();
   for(const [key,select] of selects){
    const first=select.options[0];
    if(first.value==='Default'){
     first.hidden=true;
     first.disabled=true;
     first.textContent='Loading default…';
    }
    const saved=profile.applicationAnswers?.[key];
    select.value=saved==null||saved==='Default'?first.value:saved;
   }
   pending=unresolved().length?resolveDefaults(version):null;
  },
  async read(){
   const version=revision;
   if(unresolved().length){
    await (pending||resolveDefaults(version));
    if(version!==revision)throw Error('Profile changed. Try again.');
    pending=null;
    if(unresolved().length)throw Error('Could not load default answers. Save again to retry or choose the missing answers.');
   }
   const contractNA=mode.value==='custom'?serializeContractScope(contracts.value):mode.value;
   if(mode.value==='custom'&&(!contractNA.replace(/[;\s]/g,'')||/^(?:all companies|n\s*\/\s*a)$/i.test(contractNA)))
    throw Error('Enter company names or select N/A for all companies.');
   const raw=compensation.value.trim();
   if(raw&&!/^\$?(?:[1-9]\d{0,8}|[1-9]\d{0,2}(?:,\d{3}){1,2})$/.test(raw))
    throw Error('Enter annual base pay in whole US dollars, such as 150000.');
   return {language:language.value.trim(),languageFluent:fluent.checked,referral:referral.value.trim(),compensation:raw.replace(/[$,]/g,''),...Object.fromEntries([...selects].map(([key,select])=>[key,select.value])),contractNA};
  }
 };
}
