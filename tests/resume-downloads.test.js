import assert from 'node:assert/strict';
import test from 'node:test';
import {matchesDownload,postingAddress,findByHeading} from '../extension/resume-downloads.js';
import {resumePath} from '../extension/local-resume.js';

test('recognize only completed, present copies of the selected profile and position',()=>{
 const path='Einer/Jane Doe/ACME-SDK Engineer/Jane Doe.pdf';
 const item={state:'complete',exists:true,filename:'C:/Users/Me/Downloads/'+path,fileSize:1024};
 assert(matchesDownload(item,path));
 assert(matchesDownload({...item,filename:item.filename.replaceAll('/','\\').replace('.pdf',' (3).pdf')},path));
 for(const change of [{state:'in_progress'},{exists:false},{fileSize:0},{filename:item.filename+'.exe'},
  {filename:item.filename.replace('ACME','Other')},{filename:item.filename.replace('Jane','Jack')}]){
  assert(!matchesDownload({...item,...change},path));
 }
});

test('lookup escapes job names and checks both native and Windows paths',async t=>{
 const profile={name:'Jane (QA)'},job={company:'C++ [R&D]',title:'Lead (Remote)'};
 const filename=('C:/Downloads/'+resumePath(profile,'',job)).replaceAll('/','\\');
 t.after(()=>{delete globalThis.chrome;});
 globalThis.chrome={downloads:{search:async q=>{
  const re=new RegExp(q.filenameRegex);
  assert(re.test(filename));
  assert(!re.test(filename.replace('Lead','Lead II')));
  return [{filename,state:'complete',exists:true,id:33}];
 }}};
 assert.equal((await findByHeading(profile,job)).downloadId,33);
});

test('same job routes share an address and distinct job identifiers stay distinct',()=>{
 for(const [posting,route] of [['https://apply.workable.com/one/j/ABC/','apply/?autofill'],
  ['https://jobs.ashbyhq.com/example/abc','/application?utm_source=test'],
  ['https://jobs.lever.co/one/abc','/apply'],
  ['https://org.wd3.myworkdayjobs.com/careers/job/Engineer_R1','/apply/autofillWithResume']]){
  assert.equal(postingAddress(posting),postingAddress(posting+route));
 }
 for(const prefix of ['https://example.test/job?id=','https://example.test/#apply/','https://example.test/?ashby_jid=']){
  assert.notEqual(postingAddress(prefix+'1'),postingAddress(prefix+'2'));
 }
});

test('generation requires a complete posting and preserves the end of a long description',async()=>{
 const {requireFullPosting}=await import('../extension/backend.js');
 const job={company:'Example',title:'Engineer',description:'Technical responsibilities. '.repeat(2000)+'Final requirement.'};
 const before=job.description;
 requireFullPosting(job);
 assert.equal(job.description,before);
 for(const text of ['', 'Too short',before+'…',before+'...\nAnnual base salary: $100',before+'\nRead more']){
  assert.throws(()=>requireFullPosting({...job,description:text}),/full job description/);
 }
 assert.throws(()=>requireFullPosting({...job,description:before.repeat(4)}),/too large/);
});
