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
  if(isParser(el))return "Autofill Application";
  const name=component(el)?.getAttribute('cx-prop-label')||kind(el);
  return name+(el.closest('.crc-form-row')?.querySelector('.crc-label-text')?.textContent.includes('*')?'*':'');
 }
 const prefix=el=>el.closest('crux-phone-component')?.innerText.match(/\+\d{1,4}/)?.[0];
 const resume='rec-file-upload-component[data-zcqa="rec_RESUME"]';
 // Autofill is a sibling of the application form, scoped to this posting.
 const parserSelector='portal-easy-resume-component';
 function parsers(){
  const forms=roots();
  if(forms.length!==1)return [];
  const portal=forms[0].closest('portal-manual-apply');
  return [...portal.querySelectorAll(parserSelector)].filter(el=>el.getAttribute('cx-prop-job-id')===jobId());
 }
 function resumeInputs(){
  const widgets=parsers();
  const inputs=widgets.length?widgets.flatMap(box=>[...box.querySelectorAll('[data-zcqa="easy_apply"] input[type=file][name="rec-easyresume_file"]')]):
   roots().flatMap(form=>[...form.querySelectorAll(resume+' input[type=file]')]);
  return inputs.filter(el=>!el.disabled);
 }
 const isParser=el=>!!el.closest(parserSelector);
 const parsedName=box=>box.querySelector('[data-zcqa="cw-resume-uploaded-name"]')?.textContent.trim();
 function parsed(box){
  const status=box.querySelector('.crc-resume-progress');
  return !!status&&!status.closest('.disN,[hidden]')&&status.getClientRects().length>0&&
   getComputedStyle(status).visibility==='visible'&&/parsed successfully/i.test(status.textContent);
 }
 function uploadState(){
  const boxes=roots().flatMap(form=>[...form.querySelectorAll(resume)]);
  const widgets=parsers();
  const attached=boxes.some(el=>el.querySelector('input[type=file]')?.files?.length||
   /\.(pdf|docx?|rtf|odt|txt)\b/i.test(el.innerText.replace(/(?:allowed|supported) (?:file )?(?:formats|types).*/ig,'')));
  return {attached:attached||widgets.some(box=>parsed(box)||!!parsedName(box)),
   uploading:[...boxes,...widgets].some(el=>!!el.querySelector('[aria-busy="true"],[role="progressbar"]'))||
    widgets.some(box=>!parsed(box)&&(!!parsedName(box)||!!box.querySelector('input[type=file]')?.files?.length))};
 }
 async function waitForParse(file,valid,pause){
  const deadline=Date.now()+45000;
  while(Date.now()<deadline){
   await pause(250);
   if(!valid())throw Error('The Zoho application changed during résumé import.');
   const [box]=parsers();
   if(!box)continue;
   if(box.querySelector('[role="alert"]:not(:empty),[aria-invalid="true"]'))
    throw Error('Zoho reported an import error. Check Autofill Application.');
   if(!parsed(box))continue;
   const name=parsedName(box);
   if(name&&name!==file.name)throw Error('Zoho shows a different résumé. Review it before continuing.');
   return {name:file.name,size:file.size,status:'parsed'};
  }
  throw Error('Zoho did not confirm parsing. Check Autofill Application before retrying. The PDF is in Downloads/Einer.');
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
 globalThis.einerZoho={roots,controls,kind,label,prefix,resumeInputs,isParser,waitForParse,uploadState,applicationUrl,capture,open};
})();
