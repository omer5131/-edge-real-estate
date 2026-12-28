import test from 'node:test';
import assert from 'node:assert/strict';
import {pilotRequest,normalizeBatch,runPilot} from '../scripts/apify-transactions-pilot.mjs';
const now=new Date('2026-12-26T12:00:00Z');
const fixture={dealDate:'2026-12-15',dealAmount:1650000,cityName:'נתניה',neighborhoodName:'קרית נורדאו',address:'רחוב בדיקה 1',rooms:3,area:75,gush:'1',helka:'2',tatHelka:'3',assetId:'fixture-id',lat:32.28,lng:34.85,propertyType:'דירה בבית קומות'};
test('Apify pilot is bounded and does not charge without credentials',async()=>{
 const req=pilotRequest('נתניה');
 assert.equal(new URL(req.url).searchParams.get('maxTotalChargeUsd'),'1.50');
 assert.equal(req.body.maxItems,100);assert.equal(req.body.dealDateRange,'3');
 await assert.rejects(runPilot({city:'נתניה',fetcher:()=>{throw Error('must not call')}}),/APIFY_TOKEN/);
 assert.throws(()=>pilotRequest('נתניה',101));assert.throws(()=>pilotRequest('עיר לא מאושרת'));
});
test('transaction identity, validation and attribution preserve separate sales',()=>{
 const x=normalizeBatch([fixture,fixture,{...fixture,dealDate:'2026-12-16'},{...fixture,dealDate:'2026-02-30'},{...fixture,cityName:'חיפה'},{...fixture,dealAmount:0},{...fixture,lat:null}], 'נתניה',now);
 assert.equal(x.accepted,2);assert.equal(x.duplicates,1);assert.equal(x.rejected.length,4);
 assert.equal(x.records[0].ownership_fraction,null);assert.equal(x.records[0].verification_state,'candidate_unverified');assert.equal(x.records[0].price_sqm,22000);
});
