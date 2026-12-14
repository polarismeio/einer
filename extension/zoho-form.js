// Hosted Zoho Recruit replaces the posting in place when the applicant opens the form.
(()=>{
 if(globalThis.einerZoho||window!==window.top||location.protocol!=='https:'||!/^[a-z0-9-]+\.zohorecruit\.com$/i.test(location.host))return;
 const jobId=()=>location.pathname.match(/^\/jobs\/[^/]+\/(\d+)(?:\/[^/]+)?\/?$/)?.[1];
 const detail=()=>document.querySelector('career-website-detail');
 const roots=()=>jobId()?[...document.querySelectorAll('career-website-detail portal-manual-apply[id="'+jobId()+'"] form')]:[];
 const fields={First_Name:'firstName',Last_Name:'lastName',Email:'email',Mobile:'phone',Phone:'phone',
  Street:'addressLine',Zip_Code:'postalCode',City:'city',State:'stateProvince',Country:'countryName',LinkedIn__s:'linkedinUrl'};
 const component=el=>el.closest('[data-zcqa^="rec_"]');
 function kind(el){
  const key=component(el)?.dataset.zcqa.slice(4);
  return Object.hasOwn(fields,key)?fields[key]:'';
 }
 function controls(){
  return roots().flatMap(form=>[...form.querySelectorAll('input')]).filter(el=>kind(el)&&
   ['text','tel','email','url','number'].includes(el.type)&&!el.closest('lyte-drop-box,lyte-search')&&
   (!el.closest('crux-phone-component')||el.name.startsWith('rec-form_')));
 }
 function label(el){
  const name=component(el)?.getAttribute('cx-prop-label')||kind(el);
  return name+(el.closest('.crc-form-row')?.querySelector('.crc-label-text')?.textContent.includes('*')?'*':'');
 }
 const prefix=el=>el.closest('crux-phone-component')?.innerText.match(/\+\d{1,4}/)?.[0];
 const resume='rec-file-upload-component[data-zcqa="rec_RESUME"]';
 function uploadState(){
  const boxes=roots().flatMap(form=>[...form.querySelectorAll(resume)]);
  return {attached:boxes.some(el=>/\.(pdf|docx?|rtf|odt|txt)\b/i.test(el.innerText.replace(/(?:allowed|supported) (?:file )?(?:formats|types).*/ig,''))),
   uploading:boxes.some(el=>!!el.querySelector('[aria-busy="true"],[role="progressbar"]'))};
 }
 let saved;
 function capture(){
  const page=detail(),description=page?.querySelector('#cw-rich-description')?.innerText.trim();
  const title=page?.querySelector('h1.job_detil')?.firstChild?.textContent.trim();
  const company=page?.querySelector('share-job[cx-prop-company-name]')?.getAttribute('cx-prop-company-name')?.trim();
  if(jobId()&&title&&company&&description?.length>=100&&description.length<=150000)
   saved={url:location.href,title,company,description,source:'page:#cw-rich-description'};
  if(!saved||saved.url!==location.href||(title&&title!==saved.title)||(company&&company!==saved.company))
   throw Error('Reopen the Zoho job description and press Apply to prepare a résumé.');
  return saved;
 }
 const opener=()=>jobId()&&!roots().length&&detail()?.querySelector('#detail-page-applybtn button:not(:disabled)');
 function applicationUrl(){
  if(!opener())return '';
  try{capture();}catch{} // A missing description should not prevent contact autofill.
  return location.href;
 }
 async function open(){
  const url=location.href;
  if(!roots().length){
   const button=opener();
   if(!button||!button.getClientRects().length)return false;
   applicationUrl();
   button.click();
  }
  for(let i=0;i<80&&location.href===url;i++){
   if(roots().length===1&&controls().length)return true;
   await new Promise(resolve=>setTimeout(resolve,200));
  }
  return false;
 }
 globalThis.einerZoho={roots,controls,kind,label,prefix,isResume:el=>!!el.closest(resume),uploadState,applicationUrl,capture,open};
})();
