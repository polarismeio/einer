import test from 'node:test';
import assert from 'node:assert/strict';
import '../extension/application-options.js';
import {answersFor,category} from '../extension/questions.js';
import {standardAnswer} from '../extension/workday-values.js';

const pick=(key,...choices)=>globalThis.einerApplicationOption(key,choices,text=>text);
test('two weeks beats ranges and the range ending at two weeks wins either order',()=>{
 for(const label of ['2 weeks','Two weeks','14 days','2 weeks notice'])
  assert.equal(pick('availability','1-2 weeks',label,'2-4 weeks'),label);
 for(const label of ['1-2 weeks','1 – 2 Weeks','One to two weeks'])
  assert.equal(pick('availability','2-4 weeks','Available Immediately',label),label);
 assert.equal(pick('availability','4-6 weeks','2-4 weeks'),'2-4 weeks');
 assert.equal(pick('availability','Immediately','4-6 weeks','12 weeks'),null);
});
test('US dollars only, with exact currency code preferred',()=>{
 for(const label of ['USD','U.S. Dollar','United States Dollar (USD)','USD - US Dollar','US Dollars'])
  assert.equal(pick('currency','CAD','AUD',label,'EUR'),label);
 assert.equal(pick('currency','US Dollar','USD'),'USD');
 assert.equal(pick('currency','CAD','$','Australian Dollar','USD or EUR'),null);
});
test('Workday and the shared question engine agree on defaults without remote calls',async()=>{
 const labels=['What is your availability to start?','Notice period','Currency','Salary currency','Preferred currency','What is your desired compensation currency?'];
 const fields=labels.map((label,id)=>({label,id,status:'manual'}));
 const {answers}=await answersFor(fields,{},null,()=>assert.fail('unexpected request'));
 assert.deepEqual(answers.map(a=>a.value),['2 weeks','2 weeks','USD','USD','USD','USD']);
 for(const field of fields)assert.equal(standardAnswer(field,{}).value,answers[field.id].value);
 for(const label of ['Current salary currency','What is your desired salary (in the currency of the country you are applying for)?','Are you available immediately?'])
  assert(!['currency','availability'].includes(category(label)));
});

test('notice period accepts a 15-day ceiling for a two-week start',()=>{
 assert.equal(category('How soon can you join us? (Notice Period)'),'availability');
 assert.equal(pick('availability','Immediately','15 days or less','1 month'),'15 days or less');
 assert.equal(pick('availability','15 days or less','2 weeks'),'2 weeks');
 assert.equal(pick('availability','10 days or less'),null);
});
