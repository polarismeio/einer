import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('new profiles use browser scope while legacy records retain their original archive',async()=>{
 const source=(await readFile(new URL('../extension/backend.js',import.meta.url),'utf8')).replace('"./profile-template.js"',JSON.stringify(new URL('../extension/profile-template.js',import.meta.url).href)).replace("'./job.js'",JSON.stringify(new URL('../extension/job.js',import.meta.url).href)).replace('import { connection, browserIdentity } from "./connection.js";',`const connection=async()=>({token:'fixture'});const browserIdentity=async()=> 'a'.repeat(64);`);
 const api=await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
 const original=globalThis.fetch;
 const calls=[];
 globalThis.fetch=async(url,options)=>{calls.push({url,options});return new Response(JSON.stringify({ok:true}),{status:200,headers:{'Content-Type':'application/json'}})};
 try {
  await api.saveRemoteProfile({id:'new',browserScoped:true});
  await api.removeRemoteProfile({id:'new',browserScoped:true});
  await api.saveRemoteProfile({id:'legacy'});
  await api.removeRemoteProfile({id:'legacy'});
  assert.equal(calls[0].options.headers['X-Einer-Browser'],'a'.repeat(64));
  assert.equal(calls[1].options.headers['X-Einer-Browser'],'a'.repeat(64));
  assert.equal(calls[2].options.headers['X-Einer-Browser'],undefined);
  assert.equal(calls[3].options.headers['X-Einer-Browser'],undefined);
  for(const call of calls)assert.equal(call.options.headers.Authorization,'Bearer fixture');
  await assert.rejects(api.googleConnectionAction('invalid','connect'),/Invalid/);
 } finally {globalThis.fetch=original;}
});
