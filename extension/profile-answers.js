import {applicationRequest} from './backend.js';

const binary=['Yes','No'];
const fields=[
 ['sponsorship','Require employment sponsorship',binary],
 ['location','Currently in the United States',['Auto',...binary]],
 ['gender','Gender identity',['Man','Woman','Non-binary','Decline']],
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
  const initial=key==='location'?'Auto':key==='transgender'?'':'Default';
  const values=new Set([initial,'',...choices]);
  for(const value of values)select.add(new Option(value==='Default'?'Account default':display(value),value,value===initial,value===initial));
  selects.set(key,select);
  container.append(label,select);
 }
 container.closest('details').addEventListener('toggle',event=>{
   if(!event.target.open)return;
   // Changing the default caption never changes an explicit profile choice.
   applicationRequest('/applications/preferences').then(prefs=>{
    for(const [key,select] of selects){
     if(select.options[0].value==='Default')select.options[0].textContent='Account default · '+display(prefs[key]||'');
    }
   }).catch(()=>{});
 });
 return {
  load(profile={}){
   for(const [key,select] of selects){
    const saved=profile.applicationAnswers?.[key];
    select.value=saved??select.options[0].value;
   }
  },
  read(){return Object.fromEntries([...selects].map(([key,select])=>[key,select.value]));}
 };
}
