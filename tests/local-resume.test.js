import test from 'node:test';
import assert from 'node:assert/strict';
import {resumePath,waitForDownload,workdayResumeKey} from '../extension/local-resume.js';
function fixture(state){
 const listeners=new Set();
 const api={onChanged:{addListener:f=>listeners.add(f),removeListener:f=>listeners.delete(f)},search:async()=>state?[{id:7,state,filename:'Resume.pdf'}]:[]};
 return {api,listeners,change(next){state=next;for(const f of listeners)f({id:7,state:{current:next}});}};
}
test('download already completed before listener registration',async()=>{const f=fixture('complete');assert.equal((await waitForDownload(7,f.api)).filename,'Resume.pdf');assert.equal(f.listeners.size,0);});
test('pending download completes via event',async()=>{const f=fixture('in_progress');const p=waitForDownload(7,f.api);f.change('complete');await p;assert.equal(f.listeners.size,0);});
test('interrupted and missing downloads reject',async()=>{for(const state of ['interrupted',null]){const f=fixture(state);await assert.rejects(waitForDownload(7,f.api),/did not finish/);assert.equal(f.listeners.size,0);}});
test('timeout removes listener',async()=>{const f=fixture('in_progress');await assert.rejects(waitForDownload(7,f.api,5),/pending/);assert.equal(f.listeners.size,0);});

test('Workday PDF reuse is limited to the same owner, profile, posting and template',async()=>{
 const profile={id:'one',name:'Test Candidate',phone:'123'};
 const job={url:'https://example.test/job/1',company:'Example',title:'Engineer',description:'Build apps'};
 const template={id:'base',modifiedTime:'2026-01-02'};
 const key=(owner='a@test',p={},j={},t={})=>workdayResumeKey(owner,{...profile,...p},{...job,...j},{...template,...t});
 const saved=await key();
 assert.equal(saved,await key('A@test',{},{source:'alternate'}));
 for(const other of [key('b@test'),key(undefined,{id:'two'}),key(undefined,{phone:'456'}),
  key(undefined,{},{url:'https://example.test/job/2'}),key(undefined,{},{description:'Build services'}),
  key(undefined,{},{},{id:'different'}),key(undefined,{},{},{modifiedTime:'2026-02-01'})]){
  assert.notEqual(saved,await other);
 }
});

test('résumés go directly into the selected profile folder',()=>{
 for(const name of ['Jane Doe','Sam Lee','김민준']){
  assert.equal(resumePath({name},'Resume.pdf'),'Einer/'+name+'/Resume.pdf');
 }
 assert.throws(()=>resumePath(null,'Resume.pdf'),/profile/);
 assert.equal(resumePath({name:'CON'},'nul.pdf'),'Einer/_CON/_nul.pdf');
 assert.equal(resumePath({name:'Jane: Doe. '},'Jane Doe.pdf'),'Einer/Jane_ Doe/Jane Doe.pdf');
 assert.equal(resumePath({name:'../Jane\\Doe'},'../cv.pdf'),'Einer/_Jane_Doe/_cv.pdf');
});

test('generated PDFs use the profile name inside a separate company and position folder',()=>{
 const path=(job)=>resumePath({name:'Jane Doe'},'Jane Doe.pdf',job);
 assert.equal(path({company:'Example',title:'Senior Software Engineer'}),'Einer/Jane Doe/Example-Senior Software Engineer/Jane Doe.pdf');
 assert.equal(path({company:'../A:B',title:'Engineering / Platform\\Lead?'}),'Einer/Jane Doe/_A_B-Engineering _ Platform_Lead_/Jane Doe.pdf');
 assert.equal(path({company:'  Acme   Inc. ',title:'Developer\nII'}),'Einer/Jane Doe/Acme Inc-Developer II/Jane Doe.pdf');
 assert.equal(path({company:'',title:'Engineer'}),'Einer/Jane Doe/Jane Doe.pdf');
 const long=path({company:'会社'.repeat(100),title:'🚀'.repeat(100)});
 assert.match(long,/^Einer\/Jane Doe\/[会社]+-🚀+\/Jane Doe\.pdf$/u);
 assert.ok(Buffer.byteLength(long.split('/')[2])<=240);
 const longProfile=resumePath({name:'🚀'.repeat(100)},'Resume.pdf',{company:'Example',title:'Developer'});
 const [,folder,job,filename]=longProfile.split('/');
 assert.equal(job,'Example-Developer');
 assert.equal(filename,folder+'.pdf');
 assert.ok(longProfile.length<=200);
 assert.ok(Buffer.byteLength(filename)<=255);
});

test('job folders and profile filenames use safe Windows components',()=>{
 const job={company:'NUL',title:'Lead: QA/Testing'};
 assert.equal(resumePath({name:'CON'},'CON.pdf',job),'Einer/_CON/_NUL-Lead_ QA_Testing/_CON.pdf');
 assert.equal(resumePath({name:'Jane Doe'},'Resume.pdf',job),'Einer/Jane Doe/_NUL-Lead_ QA_Testing/Jane Doe.pdf');
});

test('download the matching DOCX alongside the PDF without accepting it as an attachment', async()=>{
 const {checkTailoredFile,checkTailoredDocx}=await import('../extension/tailored-file.js');
 const profile={name:'Jane Doe'};
 const job={company:'Company',title:'Engineer'};
 const file={id:'word',name:'Jane Doe.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',size:8,base64:btoa('PK\x03\x04word')};
 assert.deepEqual(checkTailoredDocx({...file,reviewNote:'Check skills'},profile),file);
 assert.equal(resumePath(profile,file.name,job),'Einer/Jane Doe/Company-Engineer/Jane Doe.docx');
 assert.throws(()=>checkTailoredDocx({...file,name:'Other.docx'},profile));
 assert.throws(()=>checkTailoredDocx({...file,base64:btoa('%PDF-xyz')},profile));
 assert.throws(()=>checkTailoredFile(file,profile));
});

test('PDF downloads and attachments exclude review notes and keep the matching Word file ID',async()=>{
 const {checkTailoredFile}=await import('../extension/tailored-file.js');
 const file={id:'pdf',docxId:'word',name:'Jane Doe.pdf',mimeType:'application/pdf',size:12,base64:btoa('%PDF-fixture')};
 const response={...file,reviewNote:'Verify before sending. Included - Python. Not demonstrated - Rust.'};
 assert.deepEqual(checkTailoredFile(response,{name:'Jane Doe'}),file);
});
