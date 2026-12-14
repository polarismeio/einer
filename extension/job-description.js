// Capture job content only. Never include application inputs, uploaded files or other page forms.
(() => {
 if(globalThis.einerJobDescription)return;
 const LIMIT=150000;
 function text(node){
  const copy=node.cloneNode(true);
  copy.querySelectorAll('script,style,noscript,nav,footer,form,input,textarea,select,button,iframe,svg').forEach(el=>el.remove());
  copy.querySelectorAll('br').forEach(el=>el.replaceWith('\n'));
  copy.querySelectorAll('p,div,section,article,li,h1,h2,h3,h4,ul,ol').forEach(el=>el.append('\n'));
  return (copy.textContent||'').replace(/[\t ]+/g,' ').replace(/ *\n */g,'\n').replace(/\n{3,}/g,'\n\n').trim();
 }
 function htmlText(html){const template=document.createElement('template');template.innerHTML=html;return text(template.content);}
 function capture(){
  const workable=globalThis.einerWorkable?.capture();
  if(workable)return workable;
  if(globalThis.einerZoho)return globalThis.einerZoho.capture();
  if(location.protocol!=='https:'&&location.protocol!=='http:')throw Error('Open a job page first.');
  const postings=[];
  function visit(value,depth=0){
   if(!value||typeof value!=='object'||depth>12)return;
   if(Array.isArray(value)){value.slice(0,100).forEach(item=>visit(item,depth+1));return;}
   const types=Array.isArray(value['@type'])?value['@type']:[value['@type']];
   if(types.includes('JobPosting'))postings.push(value);
   if(value['@graph'])visit(value['@graph'],depth+1);
  }
  for(const node of [...document.querySelectorAll('script[type="application/ld+json"]')].slice(0,20)){
   if(node.textContent.length>1000000)continue;
   try{visit(JSON.parse(node.textContent));}catch{/* A malformed metadata block is not the job description. */}
  }
  const canonical=value=>{try{const url=new URL(value,location.href);url.hash='';return url.href;}catch{return '';}};
  const matching=postings.filter(item=>typeof item.url==='string'&&canonical(item.url)===canonical(location.href));
  const posting=matching.length===1?matching[0]:postings.length===1?postings[0]:null;
  if(postings.length>1&&!posting)throw Error('Open one specific job, rather than a page listing multiple jobs.');
  const greenhouse=['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io'].includes(location.hostname);
  const selectors=greenhouse?['.job__description','#content','.job-description','[itemprop="description"]']:['[data-testid="job-description"]','.job-description','[itemprop="description"]'];
  if(posting&&!greenhouse)selectors.push('section[aria-labelledby="role-title"]');
  let description='',source='';
  for(const selector of selectors){
   const nodes=[...document.querySelectorAll(selector)];
   if(nodes.length!==1)continue;
   const candidate=text(nodes[0]);
   if(candidate.length>=100){description=candidate;source='page:'+selector;break;}
  }
  if(globalThis.einerWorkable){
   const sections=document.querySelectorAll('section[data-ui="job-description"],section[data-ui="job-requirements"],section[data-ui="job-benefits"]');
   const content=[...sections].map(text).join('\n');
   if(content.length>=100){description=content;source='page:workable';}
  }
  if(!description&&typeof posting?.description==='string'){description=htmlText(posting.description);source='JobPosting.description';}
  if(location.hostname==='jobs.ashbyhq.com'&&description.length>=100){
   const salary=posting?.baseSalary,range=salary?.value;
   if(salary?.currency==='USD'&&range?.unitText==='YEAR'&&Number.isFinite(range.minValue)&&Number.isFinite(range.maxValue)&&range.minValue>0&&range.minValue<=range.maxValue)
    description+='\nAnnual base salary: $'+range.minValue+' - $'+range.maxValue+' USD';
  }
  if(description.length<100)throw Error('Could not find a complete job description. Open the job details page and try again.');
  if(description.length>LIMIT)throw Error('The job description is too large to process safely. Nothing was sent.');
  const organization=posting?.hiringOrganization;
  const company=(typeof organization==='string'?organization:typeof organization?.name==='string'?organization.name:greenhouse?document.title.match(/\bat\s+(.+?)\s*$/i)?.[1]||'':'').trim();
  const title=(typeof posting?.title==='string'?posting.title:document.querySelector('h1')?.textContent||'').trim();
  if(!title||!company)throw Error('The job title or company could not be identified. Nothing was sent.');
  if(title.length>300||company.length>200)throw Error('Job metadata is unexpectedly long. Nothing was sent.');
  return {url:location.href,title,company,description,source};
 }
 globalThis.einerJobDescription={capture};
})();
