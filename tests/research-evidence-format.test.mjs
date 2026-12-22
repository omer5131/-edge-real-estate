import test from 'node:test';
import assert from 'node:assert/strict';
import {evidenceRentRows,evidenceSalePrice} from '../ui/evidence-format.ts';

test('nested current and historical rent fields stay visible with correct address and classification',()=>{
 const e={reported_address:'Test 5',examples:[{area_sqm:60,rooms:3,published_date:'2026-11-19',asking_rent_nis_monthly:4000},{asking_rent_nis:2900,address:'Test 6',area_sqm:50}]};
 assert.deepEqual(evidenceRentRows(e),[
  {amount:4000,kind:'asking',address:'Test 5',area:60,rooms:3,date:'2026-11-19',availableFrom:null},
  {amount:2900,kind:'asking',address:'Test 6',area:50,rooms:null,date:null,availableFrom:null}
 ]);
 assert.equal(evidenceRentRows({asking_rent_nis_monthly:5000,available_from:'2025-08-01'})[0].availableFrom,'2025-08-01');
 assert.equal(evidenceRentRows({reported_rent_nis_monthly:3500,contract_verified:false})[0].kind,'seller_reported');
 assert.deepEqual(evidenceRentRows({asking_rent_nis_monthly:null,reported_rent_nis_monthly:'bad'}),[]);
});
test('sale price aliases preserve the source classification',()=>{
 assert.deepEqual(evidenceSalePrice({price_nis:1750000},'reported_neighborhood_sales'),{price:1750000,kind:'closed_reported'});
 assert.deepEqual(evidenceSalePrice({asking_price_nis:2300000},'newer_stock_asking'),{price:2300000,kind:'asking'});
 assert.deepEqual(evidenceSalePrice({price_nis:1000000},'unclassified'),{price:null,kind:'unknown'});
 assert.deepEqual(evidenceSalePrice({asking_price_nis:1700000},'reported_neighborhood_sales'),{price:null,kind:'closed_reported'});
 assert.deepEqual(evidenceSalePrice({amount_nis:1700000},'newer_stock_asking'),{price:null,kind:'asking'});
});
