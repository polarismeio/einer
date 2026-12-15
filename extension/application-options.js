// Shared by the isolated Workday and Greenhouse/Ashby form scripts.
(() => {
 function availability(text){
  if(text==='2 weeks')return 0;
  if(/^(?:in |within |after )?(?:2|two)(?:\s*\(2\))?[ -]*weeks?(?:['’]? notice| from now)?$/.test(text)||
     /^(?:in |within )?(?:14|fourteen) days$/.test(text))return 1;
  if(/^(?:14|15) days or less$/.test(text))return text.startsWith('14')?2:5;
  const range=text.replace(/\bone\b/g,'1').replace(/\btwo\b/g,'2')
   .match(/^(?:in |within )?(\d+)\s*(?:weeks?\s*)?(?:[-–—]|to)\s*(\d+)\s*weeks?$/);
  if(!range)return Infinity;
  const low=Number(range[1]),high=Number(range[2]);
  if(low>=high||low>2||high<2)return Infinity;
  // Prefer a range ending at two weeks, then the narrowest compatible range.
  return 2+(high-2)*10+(2-low);
 }
 function currency(text){
  if(text==='usd')return 0;
  const name=text.replace(/[().,$\s–—-]/g,'');
  return /^(?:usd(?:us|unitedstates)?dollars?|(?:us|unitedstates)dollars?(?:usd)?|usd)$/.test(name)?1:Infinity;
 }
 globalThis.einerApplicationOption=(key,options,label)=>{
  const rank=key==='availability'?availability:currency;
  let best=null,score=Infinity;
  for(const option of options){
   const text=String(label(option)||'').trim().toLowerCase().replace(/\s+/g,' ');
   const candidate=rank(text);
   if(candidate<score){best=option;score=candidate;}
   else if(candidate===score)best=null;
  }
  return best;
 };
})();
