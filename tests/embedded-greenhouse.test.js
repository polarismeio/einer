import test from 'node:test';
import assert from 'node:assert/strict';
import {greenhouseFrame} from '../extension/embedded.js';

test('requires one matching direct Greenhouse frame for employer context',()=>{
 for(const host of ['boards.greenhouse.io','job-boards.greenhouse.io','boards.eu.greenhouse.io','job-boards.eu.greenhouse.io']){
  for(const path of ['/example/jobs/42','/embed/job_app?for=example&token=42']){
   const url='https://'+host+path;
   const parent={documentId:'page',result:{url:'https://example.test/jobs?gh_jid=42',frames:[url]}};
   const child={result:{directChild:true,url}};
   assert.equal(greenhouseFrame(parent,child).parentId,'page');
   assert.equal(greenhouseFrame(parent,{result:{directChild:false,url}}),null);
   parent.result.frames.push(url);
   assert.equal(greenhouseFrame(parent,child),null);
   parent.result.frames.pop();
   parent.result.url='https://example.test/jobs?gh_jid=43';
   assert.equal(greenhouseFrame(parent,child),null);
  }
 }
});
