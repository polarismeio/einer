// Keep the Apply action alive when switching tabs on Ashby replaces the document.
export async function openAshbyApplication({tabId,documentId,url,documentKey}){
 const target={tabId,documentIds:[documentId]};
 await chrome.scripting.executeScript({target,files:['job-description.js']});
 const [source]=await chrome.scripting.executeScript({target,func:()=>{
  const scan=globalThis.einerGreenhouse.scan();
  const {title,company}=globalThis.einerJobDescription.capture();
  return {url:scan.url,key:scan.documentKey,link:scan.applicationUrl,title,company};
 }});
 const job=source?.result;
 if(!job?.link||job.key!==documentKey||job.url!==url)throw Error('The posting changed. Reopen the job and try again.');
 const destination=new URL(job.link),original=new URL(url);
 if(destination.origin!==original.origin||destination.pathname.replace(/\/$/,'')!==original.pathname.replace(/\/$/,'')+'/application')
  throw Error('The application link points to another job.');
 const tab=await chrome.tabs.get(tabId);
 if(tab.url!==url||!tab.active)throw Error('Return to the job and press Apply again.');
 await chrome.tabs.update(tabId,{url:job.link});
 const deadline=Date.now()+20000;
 let injected=false;
 while(Date.now()<deadline){
  await new Promise(resolve=>setTimeout(resolve,200));
  const current=await chrome.tabs.get(tabId);
  if(current.url===url&&!injected)continue;
  if(current.url!==job.link)throw Error('Application changed. Check the job before continuing.');
  if(current.status!=='complete')continue;
  const top={tabId,frameIds:[0]};
  if(!injected){
   await chrome.scripting.executeScript({target:top,files:['ashby-form.js','application-options.js','greenhouse-form.js','job-description.js']});
   injected=true;
  }
  const [page]=await chrome.scripting.executeScript({target:top,func:()=>{
   const scan=globalThis.einerGreenhouse?.scan();
   if(!scan?.ashby||!scan.fields.length)return null;
   const {title,company}=globalThis.einerJobDescription.capture();
   return {scan,title,company};
  }});
  if(!page?.result)continue;
  const {scan,title,company}=page.result;
  if(scan.url!==job.link||title!==job.title||company!==job.company)
   throw Error('Ashby opened a different posting. No fields were filled.');
  return {scan,documentId:page.documentId};
 }
 throw Error('Ashby did not load the application. Open the Application tab and retry.');
}
