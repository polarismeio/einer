// Mirror Astra's safe_name for generated PDFs.
export function safeName(value,limit){
 const clean=value.replace(/[\x00-\x1f\x7f/\\:*?"<>|]/g,'_').replace(/^[ .]+|[ .]+$/g,'');
 return Array.from(clean).slice(0,limit).join('')||'Resume';
}
// The file ID identifies the artifact. The filename is only an additional
// profile consistency check.
function checkArtifact(file,profile,extension,mime,header){
 if(!file||typeof file.id!=='string'||!/^[A-Za-z0-9_-]{1,200}$/.test(file.id)||file.mimeType!==mime||
    !Number.isInteger(file.size)||file.size<header.length||file.size>5*1024*1024||
    typeof file.base64!=='string'||file.base64.length>7*1024*1024)throw Error('Invalid generated resume file.');
 const bytes=atob(file.base64);
 if(bytes.length!==file.size||!bytes.startsWith(header))throw Error('Invalid generated resume file.');
 if(!profile.name||file.name!==safeName(profile.name,100)+extension)throw Error('The generated '+extension.slice(1).toUpperCase()+' name does not match the selected profile. Check your profile and retry.');
 return file;
}
export function checkTailoredFile(file,profile){
 return checkArtifact(file,profile,'.pdf','application/pdf','%PDF-');
}
export function checkTailoredDocx(file,profile){
 return checkArtifact(file,profile,'.docx','application/vnd.openxmlformats-officedocument.wordprocessingml.document','PK\x03\x04');
}

// Review notes belong in the panel only, never in the attachment.
export function reviewSuffix(file){
 const note=typeof file?.reviewNote==='string'?file.reviewNote.trim():'';
 return note?' '+note:'';
}
