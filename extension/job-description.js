// Capture job content only. Never include application inputs, uploaded files or other page forms.
(() => {
 if(globalThis.einerJobDescription?.version===9)return;
 const LIMIT=150000;
 function text(node){
  const copy=node.cloneNode(true);
  copy.querySelectorAll('script,style,noscript,nav,footer,form,input,textarea,select,button,iframe,svg').forEach(el=>el.remove());
  copy.querySelectorAll('br').forEach(el=>el.replaceWith('\n'));
  copy.querySelectorAll('p,div,section,article,li,h1,h2,h3,h4,ul,ol').forEach(el=>el.append('\n'));
  return (copy.textContent||'').replace(/[\t ]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 }
 function htmlText(html){const template=document.createElement('template');template.innerHTML=html;return text(template.content);}
 // Only send visible posting prose. Never send HTML, URLs, controls or account panels.
 let recovered;
 function snapshot(){
  const root=document.querySelector('main,[role=main]')||document.body;
  const skip=ignored+(location.hostname==='jobs.gem.com'?', [class*="formContainer-"]':'')+',label,fieldset,button,[role=dialog],[role=navigation],[role=textbox],[contenteditable],[data-account],[role=banner],[autocomplete],.account-panel,.user-menu';
  const lines=[];
  const redact=s=>clean(s).replace(/https?:\/\/\S+|\S+@\S+|\b(?:code|state|token)=[^\s]+/gi,'').trim();
  const nodes='h1,h2,h3,h4,[role=heading],p,li,div,section,article,blockquote';
  for(const node of root.querySelectorAll(nodes)){
   if(node.closest(skip)||node.querySelector(nodes+','+skip+',input,textarea,select')||!visible(node))continue;
   if(/@|(?:\d[ .()-]*){10,}/.test(node.innerText))continue;
   const line=redact(node.innerText);
   if(!line||/applying as|signed in as|logged in as|sign out|log out|submit application|my account/i.test(line))continue;
   if(line.length>6000||lines.length>=500)return null;
   lines.push(line);
  }
  const text=lines.join('\n');
  if(text.length<100||text.length>50000||!/(?:responsibilit|experience|qualifications?|requirements?|you.ll|you will|the role|we.re hiring|we are looking|candidate|what you|about the job)/i.test(text))return null;
  return {heading:redact(document.title).slice(0,500),employer:redact(visibleMetadata().company).slice(0,200),lines};
 }
 const snapshotKey=data=>data&&JSON.stringify([data.heading,data.employer,data.lines]);
 function accept(snapshotData,posting){
  if(!snapshotData||snapshotKey(snapshot())!==snapshotKey(snapshotData))return null;
  if(posting?.source!=='page:astra'||!posting.title||!posting.company||!posting.description||
   !snapshotData.lines.join('\n').includes(posting.description))return null;
  recovered={url:location.href,data:snapshotKey(snapshotData),job:{...posting,url:location.href}};
  return recovered.job;
 }
 function capture(){
  if(recovered){
   if(recovered.url===location.href&&recovered.data===snapshotKey(snapshot()))return recovered.job;
   recovered=null;
  }
  const workable=globalThis.einerWorkable?.capture();
  if(workable)return workable;
  if(globalThis.einerZoho)return globalThis.einerZoho.capture();
  if(location.protocol!=='https:'&&location.protocol!=='http:')throw Error('Open a job page first.');
  if(linked&&linked.url===location.href&&linked.path===parentPosting()&&matchesHeading(linked.job.title))return linked.job;
  return extract(document);
 }
 // Read a single rendered job column, never the surrounding account or form.
 const ignored='form,[role=form],aside,nav,footer,[hidden],[inert],[aria-hidden=true],[contenteditable=true]';
 const visible=node=>!node.closest(ignored)&&node.getClientRects().length&&getComputedStyle(node).visibility==='visible';
 const ownCareers=()=>/^(?:www\.)?landoffer\.ai$/i.test(location.hostname)&&/^\/careers\/[^/]+\/?$/.test(location.pathname);
 const clean=value=>(value||'').replace(/\s+/g,' ').trim();
 function jobColumn(){
  const scope=document.querySelector('main,[role=main]')||document.body;
  const headings=[...scope.querySelectorAll('h2,h3,h4,[role=heading],strong,b,p,div,span')]
   .filter(node=>!node.querySelector('h2,h3,h4,[role=heading],strong,b,p,div,span')&&
    node.textContent.length<90&&visible(node));
  const title=node=>clean(node.innerText).replace(/[’‘]/g,"'").replace(/[:.]+$/,'');
  const duties=headings.filter(node=>/^(?:what you(?:'ll| will) do|(?:your |key |job )?responsibilities|the role)$/i.test(title(node)));
  const requirements=headings.filter(node=>/^(?:what we(?:'re| are) looking for|(?:minimum |preferred |basic |job )?(?:requirements|qualifications)|what you(?:'ll| will) bring|who you are)$/i.test(title(node)));
  if(duties.length!==1||!requirements.length)return '';
  for(let box=duties[0].parentElement;box&&box!==document.body;box=box.parentElement){
   if(!requirements.every(node=>box.contains(node)))continue;
   if(box===scope||box.querySelector('form,input,textarea,select,[role=form],[contenteditable=true]'))break;
   if(box.querySelectorAll('p,li').length<2)continue;
   const copy=box.cloneNode(true);
   const originals=box.querySelectorAll('*');
   copy.querySelectorAll('*').forEach((node,i)=>{
    if(!visible(originals[i])||node.matches('button,script,style,iframe,svg'))node.remove();
   });
   const content=text(copy);
   if(content.length>=100&&!/applying as|signed in as|submit application|log out/i.test(content))return content;
  }
  return '';
 }
 function visibleMetadata(){
  const scope=document.querySelector('main,[role=main]')||document.body;
  const unique=selector=>{
   const values=new Set([...scope.querySelectorAll(selector)].filter(visible).map(node=>clean(node.innerText)).filter(Boolean));
   return values.size===1?[...values][0]:'';
  };
  let heading=unique('h1,[role=heading][aria-level="1"]');
  if(ownCareers()&&(!heading||/^(?:careers|careers at landoffer|landoffer)$/i.test(heading))){
   const slug=location.pathname.split('/')[2].replace(/-/g,' ');
   const matches=[...scope.querySelectorAll('h2,h3,[role=heading]')].filter(el=>visible(el)&&clean(el.innerText).toLowerCase()===slug.toLowerCase());
   if(matches.length===1)heading=clean(matches[0].innerText);
   else if(clean(document.title).toLowerCase().startsWith(slug.toLowerCase()+' '))heading=clean(document.title).slice(0,slug.length);
   else heading='';
  }
  const headingParts=heading.match(/^(.+?)\s+at\s+(.+)$/i);
  const title=(headingParts?.[1]||heading).replace(/^apply (?:for|to)\s*:?\s*/i,'');
  const tab=clean(document.title).replace(/^Job Application for /i,'');
  let company=headingParts?.[2]||unique('[itemprop=hiringOrganization],[data-testid=company-name],.company-name');
  if(!company&&title&&tab.toLowerCase().startsWith(title.toLowerCase()+' at '))
   company=tab.slice(title.length+4).split(/\s+[|–—]\s+/)[0];
  // Only LandOffer's own careers section. The /jobs board lists other employers.
  if(!company&&ownCareers())company='LandOffer';
  return {title,company};
 }
 // Gem separates pay and description into adjacent blocks above a form-less application.
 function gemPosting(){
  if(location.hostname!=='jobs.gem.com')return null;
  const headers=[...document.querySelectorAll('[class*="jobPostingHeader-"]')].filter(node=>visible(node)&&!node.querySelector("a,button"));
  if(headers.length!==1)return null;
  const title=clean(headers[0].innerText);
  const parts=[];
  for(let node=headers[0].nextElementSibling;node;node=node.nextElementSibling){
   if(node.matches('[class*="formContainer-"]')||node.querySelector('input,textarea,select,form'))break;
   if(visible(node)&&node.matches('[class*="typography-"],[class*="attributesContainer-"]'))parts.push(node);
  }
  const about=parts.flatMap(node=>[...node.querySelectorAll('h2,h3')]).filter(visible)
   .map(node=>clean(node.innerText).match(/^About (.+)$/i)?.[1]).filter(Boolean);
  const slug=location.pathname.split('/')[1].replace(/-(com|ai|org|io)$/i,'');
  const key=value=>value.toLowerCase().replace(/[^a-z0-9]/g,'');
  const company=about.find(value=>key(slug)&&key(value)===key(slug));
  const description=parts.map(node=>node.innerText.trim()).join('\n');
  if(!company||!title||title.length>300||company.length>200||description.length<100||description.length>LIMIT)return null;
  return {title,company,description,url:location.href,source:'page:gem'};
 }
 function postingData(root,path){
  const postings=[],organizations=[];
  function visit(value,depth=0){
   if(!value||typeof value!=='object'||depth>12)return;
   if(Array.isArray(value)){value.slice(0,100).forEach(item=>visit(item,depth+1));return;}
   const types=Array.isArray(value['@type'])?value['@type']:[value['@type']];
   if(types.includes('JobPosting'))postings.push(value);
   if(types.includes('Organization')&&typeof value['@id']==='string'&&typeof value.name==='string')organizations.push(value);
   if(value['@graph'])visit(value['@graph'],depth+1);
  }
  for(const node of [...root.querySelectorAll('script[type="application/ld+json"]')].slice(0,20)){
   if(node.textContent.length>1000000)continue;
   try{visit(JSON.parse(node.textContent));}catch{/* A malformed metadata block is not the job description. */}
  }
  const canonical=value=>{try{const url=new URL(value,location.href);url.hash='';return url.href;}catch{return '';}};
  const matching=postings.filter(item=>typeof item.url==='string'&&canonical(item.url)===canonical(path||location.href));
  const posting=matching.length===1?matching[0]:postings.length===1?postings[0]:null;
  if(postings.length>1&&!posting)throw Error('Open one specific job, rather than a page listing multiple jobs.');
  if(path&&(!posting||posting.url&&matching.length!==1))throw Error('Could not match the linked job posting.');
  // A JobPosting can reference its employer by @id elsewhere in the same JSON-LD graph.
  let organization=posting?.hiringOrganization;
  if(organization?.['@id']&&!organization.name){
   const names=new Set(organizations.filter(item=>item['@id']===organization['@id']).map(item=>item.name.trim()).filter(Boolean));
   if(names.size===1)organization=[...names][0];
  }
  return {posting,organization};
 }
 // A download lookup only needs the job heading, never the description or form.
 function metadata(){
  const {posting,organization}=postingData(document);
  const fallback=visibleMetadata();
  const title=clean(posting?.title)||fallback.title;
  const company=clean(typeof organization==='string'?organization:organization?.name)||fallback.company;
  return title&&company?{title,company}:null;
 }
 function extract(root,path){
  if(!path){
   const gem=gemPosting();
   if(gem)return gem;
  }
  if(!path&&/^(www\.)?comeet\.com$/.test(location.hostname)){
   const title=clean(document.querySelector('[data-qa=positionTitle] > span')?.innerText);
   const tab=clean(document.title);
   const company=tab.startsWith(title+' at ')?tab.slice(title.length+4).trim():'';
   const sections=[...document.querySelectorAll('[data-qa=positionDescription],[data-qa=positionRequirements]')].filter(visible);
   const description=sections.map(text).join('\n');
   if(title&&company&&title.length<=300&&company.length<=200&&description.length>=100&&description.length<=LIMIT&&
      sections.filter(node=>node.dataset.qa==='positionDescription').length===1)
    return {url:location.href,title,company,description,source:'page:comeet'};
  }
  const {posting,organization}=postingData(root,path);
  const greenhouse=['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(location.hostname);
  const selectors=greenhouse?['.job__description','#content','.job-description','[itemprop="description"]']:['[data-testid="job-description"]','.job-description','[itemprop="description"]'];
  if(posting&&!greenhouse)selectors.push('section[aria-labelledby="role-title"]');
  if(path)selectors.push('article .prose','article');
  let description='',source='';
  for(const selector of selectors){
   const nodes=[...root.querySelectorAll(selector)];
   if(nodes.length!==1)continue;
   const candidate=text(nodes[0]);
   if(candidate.length>=100){description=candidate;source='page:'+selector;break;}
  }
  if(globalThis.einerWorkable){
   const sections=document.querySelectorAll('section[data-ui="job-description"],section[data-ui="job-requirements"],section[data-ui="job-benefits"]');
   const content=[...sections].map(text).join('\n');
   if(content.length>=100){description=content;source='page:workable';}
  }
  if(typeof posting?.description==='string'){
   const structured=htmlText(posting.description);
   // A visible excerpt may omit the qualifications and benefits at the end.
   const prefix=clean(description).replace(/(?:read more|show more|see more|view full (?:job )?description)$/i,'').trim().replace(/(?:\.{3}|…)$/,'').trim();
   if(!description||structured.length>description.length&&clean(structured).startsWith(prefix)){
    description=structured;source='JobPosting.description';
   }
  }
  if(location.hostname==='jobs.ashbyhq.com'&&description.length>=100){
   const salary=posting?.baseSalary,range=salary?.value;
   if(salary?.currency==='USD'&&range?.unitText==='YEAR'&&Number.isFinite(range.minValue)&&Number.isFinite(range.maxValue)&&range.minValue>0&&range.minValue<=range.maxValue)
    description+='\nAnnual base salary: $'+range.minValue+' - $'+range.maxValue+' USD';
  }
  if(description.length<100&&!path){
   const column=jobColumn();
   if(column){description=column;source='page:role-sections';}
  }
  if(description.length<100)throw Error('Could not find a complete job description. Open the job details page and try again.');
  if(description.length>LIMIT)throw Error('The job description is too large to process safely. Nothing was sent.');
  const fallback=!path&&(!posting?.title||!(typeof organization==='string'||organization?.name))?visibleMetadata():{};
  const company=(typeof organization==='string'?organization:typeof organization?.name==='string'?organization.name:greenhouse?document.title.match(/\bat\s+(.+?)\s*$/i)?.[1]||'':'').trim()||fallback.company;
  const title=(typeof posting?.title==='string'?posting.title:fallback.title||(!path&&source==='page:role-sections'?'':root.querySelector('h1')?.textContent)||'').trim();
  if(!title||!company)throw Error('The job title or company could not be identified. Nothing was sent.');
  if(title.length>300||company.length>200)throw Error('Job metadata is unexpectedly long. Nothing was sent.');
  return {url:location.href,title,company,description,source};
 }
 // Some sites put the role and application on separate pages. Only read a
 // linked parent posting on this origin, without referral parameters or cookies.
 let linked;
 function leverApplication(){
  return /^jobs(?:\.eu)?\.lever\.co$/.test(location.hostname)&&
    /^\/[\w-]+\/[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}\/apply\/?$/i.test(location.pathname);
 }
 function parentPosting(){
  if(location.protocol==='https:'&&leverApplication())return location.origin+location.pathname.replace(/\/apply\/?$/,'');
  if(location.protocol!=='https:'||!/^\/(?:[^/]+\/)*(?:job|jobs|careers|positions)\/[^/]+\/apply\/?$/i.test(location.pathname))return '';
  const path=location.pathname.replace(/\/apply\/?$/i,'');
  return [...document.links].some(a=>a.origin===location.origin&&a.pathname.replace(/\/$/,'')===path)?location.origin+path:'';
 }
 function matchesHeading(title){
  const clean=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
  const role=clean(title);
  if(leverApplication()){
   const headings=document.querySelectorAll('.posting-header h2');
   return headings.length===1&&clean(headings[0].textContent)===role;
  }
  return [...document.querySelectorAll('h1')].some(h=>{
   const heading=clean(h.textContent);
   return heading===role||heading.replace(/^apply(?: for)?\s*:\s*|^apply for\s+/,'')===role;
  });
 }
 async function loadApplication(){
  linked=null;
  try{return capture();}catch(error){
   const path=parentPosting(),url=location.href;
   if(!path)throw error;
   const response=await fetch(path,{credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(8000)});
   if(!response.ok||!response.headers.get('content-type')?.includes('text/html'))throw error;
   const html=await response.text();
   if(html.length>3000000)throw error;
   const template=document.createElement('template');
   template.innerHTML=html;
   const job=extract(template.content,path);
   if(url!==location.href||parentPosting()!==path||!matchesHeading(job.title))throw error;
   linked={url,path,job};
   return job;
  }
 }
 globalThis.einerJobDescription={version:9,metadata,snapshot,accept,capture,loadApplication};
})();
