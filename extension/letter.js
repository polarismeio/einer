// Only written fields. File pickers and links need different handling.
export function letterField(field){
 return (field.freeText||['textarea','text'].includes(field.type))&&
  /^(?:please )?(?:(?:enter|paste|write|provide|add|include) )?(?:your |a )?cover[ -]?letter(?: here)?(?:\s*[-:(*]?\s*(?:optional|required)\)?)?[.:*\s]*$/i.test(field.label.trim());
}
export function letterPrompt(field){
 const max=field.maxLength||field.limit;
 const context=[field.help,field.placeholder].filter(Boolean).join(' ').trim();
 const hint=/\b(?:why|what|describe|explain|include|tell|share)\b/i.test(context)&&!/@|https?:|salary|password|citizen|visa|sponsor|disability|gender|phone|email/i.test(context)
  ?' Employer prompt: '+context.slice(0,220):'';
 return {label:'Write a 100 to 150 word cover letter for this company and position. Connect the job description to my relevant experience in the tailored resume and saved work history. Use plain conversational English.'+hint,
  minimum:100,limit:150,characters:Math.min(4000,max>0?max:4000)};
}

// Only wait when the form actually needs a letter. Reuse the task already
// started by Apply, including a task returned from Astra's cache.
export async function letterTask(generation,status,check,progress){
 const prepared=await generation;
 if(!prepared)return;
 // A missing template or a rejected resume request must not block a
 // separate letter based on this profile and the same job description.
 if(prepared.error){await check();return;}
 const {task}=prepared;
 let state=task;
 for(let i=0;state?.state==='running'&&i<130;i++){
  await check();
  if(!i)await progress('Waiting for the tailored résumé to draft your cover letter…');
  await new Promise(resolve=>setTimeout(resolve,2000));
  state=await status('/status',{id:task.id});
  if(state.id!==task.id)throw Error('Résumé task changed.');
 }
 await check();
 if(state?.state==='failed'||state?.state==='error')return;
 if(!task?.id||state?.state!=='complete')throw Error('The tailored résumé is unavailable.');
 return task.id;
}
