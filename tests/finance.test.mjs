import test from 'node:test';
import assert from 'node:assert/strict';
import {simulate,financingTerms} from '../src/finance.mjs';
test('Prazos por modelo e troca de carro para scooter',()=>{
  for(const slug of ['luzion-tres-rodas','sx-sq3','xiangyuan-sx-sq4']){
    assert.equal(financingTerms(slug).options.at(-1),120);
    assert.equal(financingTerms(slug,120).months,120);
  }
  for(const slug of ['vespy','raider-s4']){
    assert.deepEqual(financingTerms(slug,120),{options:[24,36],months:36});
    assert.equal(financingTerms(slug,24).months,24);
  }
});
for(const price of [1200,1400,7995])for(const upfront of [true,false]){
  test('Simulação '+price+' comissão antecipada '+upfront,()=>{
    for(const n of [24,36,48,60,72,84,96,108,120]){
      const x=simulate(price,0,n,9,350,upfront);
      assert.ok(x.apr>9);
      assert.equal(x.capital,price+(upfront?0:350));
      assert.ok(Math.abs(x.total-price-350-x.tax-x.interest)<1e-7);
      const r=(1+x.apr/100)**(1/12)-1;
      const pv=Array.from({length:n},(_,i)=>x.payment/(1+r)**(i+1)).reduce((a,b)=>a+b);
      assert.ok(Math.abs(pv+x.tax+(upfront?350:0)-price)<1e-6);
    }
  });
}
test('Entrada máxima com encargos superiores ao crédito líquido',()=>{
  assert.equal(simulate(1200,960,60,8.5,350,true).apr,null);
});
