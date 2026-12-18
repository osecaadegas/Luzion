import test from 'node:test';
import assert from 'node:assert/strict';
import {estimate,defaults} from '../src/savings.mjs';

test('Custos de 30 dias e poupança de 365 e 1825 dias',()=>{
  const result=estimate(defaults);
  assert.deepEqual(result.costs.map(n=>n.toFixed(2)),['102.38','13.86']);
  assert.equal(result.monthly.toFixed(2),'88.52');
  assert.equal(estimate(defaults,365).saving,result.yearly);
  assert.equal(estimate(defaults,1825).saving.toFixed(2),'5384.66');
});
test('Distância e energia alteram os resultados',()=>{
  const high=estimate([60,...defaults.slice(1)]);
  assert.equal(high.co2,2*estimate(defaults).co2);
  assert.equal(high.monthly,2*estimate(defaults).monthly);
  assert.ok(estimate([30,4,1.4,.45,12]).saving>0);
});
