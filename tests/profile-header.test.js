import test from 'node:test';
import assert from 'node:assert/strict';
import { profileHeader } from '../extension/profile-header.js';
const item = (str,y,height=12,x=200) => ({str,height,transform:[1,0,0,1,x,y]});
const header = (...lines) => [item('James Han',750,24),...lines,item('Experience',650,18)];
test('equal-sized geographic location is separate from headline', () => {
  assert.deepEqual(profileHeader(header(item('Software Engineer at Meta',724),item('San Francisco Bay Area',708))), {
    fullName:'James Han',title:'Software Engineer at Meta',location:'San Francisco Bay Area'
  });
});
test('multiline headlines remain intact before a geographic location', () => {
  const p=profileHeader(header(item('Software Engineer',724),item('at Meta',710),item('Greater London Area',696)));
  assert.equal(p.title,'Software Engineer at Meta'); assert.equal(p.location,'Greater London Area');
});
test('smaller location typography remains supported', () => {
  const p=profileHeader(header(item('Software Engineer at Meta',724),item('Berlin, Germany',708,10)));
  assert.equal(p.location,'Berlin, Germany');
});
test('ambiguous headline continuation is not guessed as a location', () => {
  const p=profileHeader(header(item('Software Engineer',724),item('Building distributed systems',708)));
  assert.equal(p.location,''); assert.equal(p.title,'Software Engineer Building distributed systems');
});
test('geographic words within a single headline are not moved', () => {
  const p=profileHeader(header(item('Software Engineer in San Francisco Bay Area',724)));
  assert.equal(p.location,'');
});
