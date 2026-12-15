import test from 'node:test';
import assert from 'node:assert/strict';
import {candidateScenarios,priceForNetYield,replacementValueRange} from '../.server-test/server/candidateScenario.js';
const inputs={price:1000000,equityPct:50,interestPct:5,loanYears:25,monthlyRent:4500,vacancyPct:5,annualOperating:6000,purchaseTax:0,otherCosts:20000,renovation:50000,exitYears:5,appreciationPct:0,saleCostPct:2,saleTax:0};
test('requires explicit rent, taxes and valid numeric assumptions',()=>{
 assert.throws(()=>candidateScenarios({...inputs,monthlyRent:''}),/monthlyRent/);
 assert.throws(()=>candidateScenarios({...inputs,purchaseTax:null}),/purchaseTax/);
 assert.throws(()=>candidateScenarios({...inputs,equityPct:120}),/equityPct/);
 assert.throws(()=>candidateScenarios({...inputs,exitYears:1.2}),/years/);
});
test('same engine generates stress, base and upside without implied forecast',()=>{
 const {scenarios}=candidateScenarios(inputs);
 const [stress,base,upside]=scenarios;
 assert.equal(base.outputs.equityRequiredNis,570000);
 assert.equal(base.outputs.grossYieldPct,5.4);
 assert.ok(stress.outputs.monthlyCashFlowNis<base.outputs.monthlyCashFlowNis);
 assert.ok(upside.outputs.monthlyCashFlowNis>base.outputs.monthlyCashFlowNis);
 assert.ok(stress.outputs.projectedProfitNis<base.outputs.projectedProfitNis);
 assert.equal(base.outputs.maxPurchasePriceForTargetReturnNis,null);
});

test('net-yield purchase cap uses explicit cost and operating assumptions',()=>{
 assert.equal(priceForNetYield({...inputs,targetYieldPct:5}).maxPrice,836000);
 assert.equal(priceForNetYield({...inputs,targetYieldPct:5,purchaseTax:''}),null);
 assert.equal(priceForNetYield({...inputs,targetYieldPct:5,monthlyRent:0}).maxPrice,null);
});
test('replacement value is conditional on all three valid inputs',()=>{
 assert.deepEqual(replacementValueRange({area:80,lowPriceSqm:20000,highPriceSqm:28000}),{low:1600000,high:2240000});
 assert.equal(replacementValueRange({area:'',lowPriceSqm:20000,highPriceSqm:28000}),null);
 assert.equal(replacementValueRange({area:80,lowPriceSqm:28000,highPriceSqm:20000}),null);
});
