// Mirror Astra's safe_name for generated PDFs.
export function safeName(value,limit){
 const clean=value.replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g,'_').replace(/^[ .]+|[ .]+$/g,'');
 return Array.from(clean).slice(0,limit).join('')||'Resume';
}
// The Drive file ID identifies the artifact. The filename is only an additional
// profile consistency check.
export function checkTailoredFile(file,profile){
 if(typeof file.name!=='string'||typeof file.id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(file.id)||file.mimeType!=='application/pdf'||!Number.isInteger(file.size)||file.size<5||file.size>5*1024*1024||typeof file.base64!=='string'||file.base64.length>7*1024*1024||atob(file.base64).length!==file.size||!atob(file.base64).startsWith('%PDF-'))throw Error('Invalid generated resume file.');
 if(!profile.name||file.name!==safeName(profile.name,100)+'.pdf')throw Error('The generated PDF name does not match the selected profile. Check your profile and retry.');
 return file;
}

// Review notes belong in the panel only, never in the attachment.
export function reviewSuffix(file){
 const note=typeof file?.reviewNote==='string'?file.reviewNote.trim():'';
 return note?' '+note:'';
}
