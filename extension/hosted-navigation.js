// A hosted board is useful only when the visible frame identifies one job.
export function ashbyEmbed(parent,children=[]){
 const page=new URL(parent);
 if(page.protocol!=='https:')return '';
 const jobs=children.map(src=>new URL(src)).filter(link=>
  link.origin==='https://jobs.ashbyhq.com'&&!link.username&&!link.password&&
  /^\/[\w-]+\/[\w-]+(?:\/application)?\/?$/.test(link.pathname));
 if(jobs.length!==1)return '';
 const job=jobs[0],ids=page.searchParams.getAll('ashby_jid');
 if(ids.length&&(ids.length!==1||ids[0]!==job.pathname.split('/')[2]))return '';
 return job.href;
}

// Keep the Apply action alive when switching tabs on Ashby or Workable replaces the document.
export async function openHostedApplication({tabId,documentId,url,documentKey,topUrl=url}){
 const workable=new URL(url).origin==='https://apply.workable.com';
 const platform=workable?'Workable':'Ashby';
 const target={tabId,documentIds:[documentId]};
 await chrome.scripting.executeScript({target,files:['job-description.js']});
 const [source]=await chrome.scripting.executeScript({target,func:()=>{
  const scan=globalThis.einerGreenhouse.scan();
  const posting=globalThis.einerJobDescription.capture();
  if(posting.url!==scan.url)return null;
  return {...posting,key:scan.documentKey,link:scan.applicationUrl};
 }});
 const job=source?.result;
 if(!job?.link||job.key!==documentKey||job.url!==url)throw Error('The posting changed. Reopen the job and try again.');
 const destination=new URL(job.link),original=new URL(url);
 if(destination.origin!==original.origin||destination.pathname.replace(/\/$/,'')!==original.pathname.replace(/\/$/,'')+(workable?'/apply':'/application'))
  throw Error('The application link points to another job.');
 if(topUrl!==url){
  const [parent]=await chrome.scripting.executeScript({target:{tabId,frameIds:[0]},func:()=>{
   const page=globalThis.einerGreenhouse?.scan();
   return page&&{url:page.url,children:page.children};
  }});
  if(workable||original.origin!=='https://jobs.ashbyhq.com'||parent?.result?.url!==topUrl||
     ashbyEmbed(topUrl,parent.result.children)!==url)throw Error('The embedded Ashby job changed. Reopen the posting.');
  destination.searchParams.delete('embed');
  destination.searchParams.delete('noChrome');
  job.link=destination.href;
 }
 const tab=await chrome.tabs.get(tabId);
 if(tab.url!==topUrl||!tab.active)throw Error('Return to the job and press Apply again.');
 await chrome.tabs.update(tabId,{url:job.link});
 const deadline=Date.now()+20000;
 let injected=false;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,200));
  const current=await chrome.tabs.get(tabId);
  if(current.url===topUrl&&!injected)continue;
  if(current.url!==job.link)throw Error('Application changed. Check the job before continuing.');
  if(current.status!=='complete')continue;
  const top={tabId,frameIds:[0]};
  if(!injected){
   await chrome.scripting.executeScript({target:top,files:['ashby-form.js','workable-form.js','application-options.js','greenhouse-form.js','job-description.js']});
   injected=true;
  }
  const [page]=await chrome.scripting.executeScript({target:top,args:[workable?job:null],func:posting=>{
   const scan=globalThis.einerGreenhouse?.scan();
   if(!(posting?scan?.workable:scan?.ashby)||!scan.fields.length)return null;
   if(posting)globalThis.einerWorkable.capture(posting);
   const {title,company}=globalThis.einerJobDescription.capture();
   return {scan,title,company};
  }});
  if(!page?.result)continue;
  const {scan,title,company}=page.result;
  if(scan.url!==job.link||title!==job.title||company!==job.company)
   throw Error(platform+' opened a different posting. No fields were filled.');
  return {scan,documentId:page.documentId};
 }
 throw Error(platform+' did not load the application. Open the Application tab and retry.');
}
