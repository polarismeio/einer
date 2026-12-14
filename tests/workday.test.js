import test from 'node:test';
import assert from 'node:assert/strict';
import {workdayEntry,workdayPosting,workdayRegistrationRoute,workdayActivationLink} from '../extension/workday.js';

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

test('registration is restricted to the same tenant and job or career site',()=>{
 const site=job.split('/job/')[0];
 assert.equal(workdayEntry(job+'/apply/applyManually?source=test'),job);
 assert.equal(workdayEntry(site+'/login'),'');
 assert(workdayRegistrationRoute(job,job+'/apply/applyManually'));
 assert(workdayRegistrationRoute(job,site+'/login?redirect=apply'));
 assert(workdayRegistrationRoute(job,site+'/createAccount'));
 assert(!workdayRegistrationRoute(job,site+'/other/login'));
 assert(!workdayRegistrationRoute(job,job+'-other/apply/applyManually'));
 assert(!workdayRegistrationRoute(job,site.replace('dentsuaegis','other')+'/login'));
});

test('an emailed link is opened only on the same Workday site',()=>{
 const origin=new URL(job).origin;
 assert(workdayActivationLink(job,origin+'/dan_global/activate/abc/'));
 for(const link of ['https://other.wd3.myworkdayjobs.com/dan_global/activate/abc/',origin+'/dan_global/userHome','javascript:alert(1)',''])
  assert.equal(workdayActivationLink(job,link),'');
});

test('Workday autofill stays on the original job',()=>{
 for(const suffix of ['/apply/autofillWithResume','/apply/autofillFromResume/?source=referral','/apply/autofill']){
  assert.equal(workdayEntry(job+suffix),job);
  assert(workdayRegistrationRoute(job,job+suffix));
  assert(!workdayRegistrationRoute(job,job+'-other'+suffix));
 }
});

test('WEX can add a locale and location folder but cannot switch posting or career site',()=>{
 const base='https://wexinc.wd5.myworkdayjobs.com';
 const original=base+'/WEXInc/job/AI-Principal-Engineer_R21940';
 const next=base+'/en-US/WEXInc/job/US---Remote/AI-Principal-Engineer_R21940/apply/autofillWithResume';
 assert(workdayRegistrationRoute(original,next));
 for(const other of [next.replace('R21940','R21941'),next.replace('WEXInc','Other'),next.replace('wd5','wd1'),next.replace('AI-','BI-')])
  assert(!workdayRegistrationRoute(original,other));
});
