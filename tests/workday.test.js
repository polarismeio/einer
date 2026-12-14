import test from 'node:test';
import assert from 'node:assert/strict';
import {workdayPosting} from '../extension/workday.js';

const job='https://dentsuaegis.wd3.myworkdayjobs.com/en-US/dan_global/job/Barcelona/Software-Developer_R1138518-1';
test('Workday navigation keeps the same posting through the menu',()=>{
 assert.equal(workdayPosting(job+'?q=software'),job);
 assert.equal(workdayPosting(job+'/apply/'),job);
 assert.notEqual(workdayPosting(job+'-other'),job);
 assert.equal(workdayPosting(job+'/apply/applyManually'),'');
});
test('does not activate on external sites, sign-in pages or job listings',()=>{
 for(const url of ['https://example.com/job/role','https://tenant.myworkdayjobs.com.example.com/job/role',
   'https://tenant.myworkdayjobs.com/en-US/site/login','https://tenant.myworkdayjobs.com/en-US/site?q=software',job.replace('https:','http:')])
   assert.equal(workdayPosting(url),'');
});
