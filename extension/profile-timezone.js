export const zoneLabel=/^(?:(?:(?:what|which)(?: is|'s)? )?(?:your |the )?(?:current |primary |local |working )?time[ -]?zone(?: (?:do you (?:work|operate) (?:from|in)|are you (?:based |located |working )?in|you work (?:from|in)))?|(?:what|which) time[ -]?zone (?:do you live in|are you in))\??(?: \((?:required|optional|utc|gmt)\))?$/i;
const key=s=>(s||'').normalize('NFD').replace(/\p{M}|\./gu,'').trim().toLowerCase();
const regions=new Intl.DisplayNames(['en'],{type:'region'});
let index;
function buildIndex(rows){
 const cities=new Map(),states=new Map(),countries=new Map();
 function add(map,name,row){
  if(!name||typeof name!=='string')return;
  const label=key(name);
  if(!map.has(label))map.set(label,new Set());
  map.get(label).add(row);
 }
 for(const row of rows){
  const [name,ascii,state,abbr,code,iso3,country,zone]=row;
  if(!zone)continue;
  add(cities,name,row);add(cities,ascii,row);
  add(states,state,row);add(states,abbr,row);
  for(const alias of [code,iso3,country,/^[A-Z]{2}$/.test(code)?regions.of(code):null])add(countries,alias,row);
 }
 return {cities,states,countries};
}
export function profileGeography(profile,rows){
 if(index?.rows!==rows)index={rows,...buildIndex(rows)};
 const {cities,states,countries}=index;
 const parts=[...new Set([...(profile.city||'').split(','),...(profile.location||'').split(',')].map(key).filter(Boolean))];
 let matches=null;
 for(const [i,part] of parts.entries()){
  const name=part.replace(/^greater /,'').replace(/ (?:bay area|metropolitan area|metro area|capital region|area)$/,'');
  const state=states.get(part);
  const country=countries.get(part==='uk'?'gb':part);
  const city=cities.get(name);
  let candidates;
  if(part==='san francisco bay area')candidates=states.get('california');
  else if(i===0&&profile.city&&city)candidates=city;
  else if(state&&part.length===2&&i>0&&!(parts.length>2&&i===parts.length-1&&country))candidates=state;
  else candidates=country||state||city;
  if(!candidates)continue;
  matches=matches?matches.filter(row=>candidates.has(row)):[...candidates];
 }
 const zones=new Set(matches?.map(row=>row[7]));
 // A country may be unambiguous even if the region spans multiple timezones.
 const codes=new Set(matches?.map(row=>row[4]));
 const code=codes.size===1?[...codes][0]:'';
 return {countryCodes:code?[code,matches[0][5]].filter(Boolean):[],zone:zones.size===1?[...zones][0]:'',
  country:/^[A-Z]{2}$/.test(code)?regions.of(code):''};
}
export function zoneAnswer(zone,field,now=new Date()){
 if(!zone)return null;
 let offset;
 try{
  offset=new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:'shortOffset'}).formatToParts(now).find(p=>p.type==='timeZoneName').value;
 }catch{return null;}
 const utc=offset.replace('GMT','UTC');
 if(field.options.length){
  const named=style=>new Intl.DateTimeFormat('en-US',{timeZone:zone,timeZoneName:style}).formatToParts(now).find(p=>p.type==='timeZoneName')?.value;
  const normalize=s=>s.toLowerCase().replace(/_/g,' ').trim();
  const generic=named('longGeneric');
  const abbr=named('shortGeneric');
  const exact=[zone,generic,abbr,named('short'),named('long'),offset,utc].filter(Boolean).map(normalize);
  const hits=field.options.filter(o=>exact.includes(normalize(o)));
  if(hits.length)return hits.length===1?hits:null;
  const choices=field.options.filter(option=>{
   const label=normalize(option).replace(/^\(?(?:utc|gmt)[+-]\d{1,2}(?::\d\d)?\)?\s*/,'').replace(/\s*\([a-z]{2,5}\)$/,'');
   return label===normalize(zone)||label===normalize(generic);
  });
  return choices.length===1?choices:null;
 }
 if(field.type!=='text')return null;
 return [/iana|continent\/city/i.test(field.placeholder)?zone:/utc/i.test(field.placeholder)?utc:offset];
}
