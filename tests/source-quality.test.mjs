import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {PGlite} from '@electric-sql/pglite';
import {inventoryObservation,captureInventoryPage,projectInventoryDetails} from '../.server-test/server/sources/yad2Inventory.js';
import {fetchCityPage} from '../.server-test/server/sources/overCityDeals.js';
const row={url:'https://www.yad2.co.il/realestate/item/coastal-north/test123',city:'חיפה',price:1100000,rooms:3,area_sqm:70,address:'Test 1',amenities:{elevator:false},published_at:null};
const evidence={identity_verified:true,active_verified:true,provider:'synthetic test fixture',license_reference:'test-only'};
test('detail requires active identity and permission evidence; scoped and nonfuture',()=>{
 const now=new Date().toISOString();
 assert.throws(()=>inventoryObservation('sale',row,'live_detail',now,{}),/permission/);
 assert.throws(()=>inventoryObservation('sale',{...row,city:'תל אביב'},'live_detail',now,evidence),/scope/);
 assert.throws(()=>inventoryObservation('sale',row,'live_detail','2099-01-01',evidence),/timestamp/);
 const o=inventoryObservation('sale',row,'live_detail',now,evidence);
 assert.equal(o.data.amenities.elevator,false);assert.equal(o.data.published_at,null);
});
test('cached pages never become live',async()=>{
 await assert.rejects(captureInventoryPage({},{market:'sale'},{provider:'web-search',context:{verification_pending:true},payload:{listings:[row]}}),/cached/);
});
test('offline projection imports fresh verified detail, excludes stale and search-only, deduplicates',async()=>{
 const db=new PGlite();
 try{
  for(const f of ['011_yad2_scrapingbee.sql','013_yad2_publication_cache.sql','014_yad2_incremental.sql','015_yad2_staging.sql','092_yad2_inventory_evidence.sql'])await db.exec(fs.readFileSync('db/'+f,'utf8'));
  const deps={query:async(q,p)=>(await db.query(q,p)).rows,transaction:async(qs)=>db.transaction(async tx=>{for(const q of qs)await tx.query(q.text,q.params);})};
  const fresh=inventoryObservation('sale',row,'live_detail',new Date().toISOString(),evidence);
  const stale=inventoryObservation('sale',{...row,url:row.url+'old'},'live_detail',new Date(Date.now()-8*86400000).toISOString(),evidence);
  for(const o of [fresh,stale])await db.query(o.write.text,o.write.params);
  await db.query("INSERT INTO edge_yad2_observations(market,listing_id,source_url,observation_kind,payload,observation_key) VALUES ('sale','cached',$1,'cached_feed',$2::jsonb,'test')",[row.url,JSON.stringify(row)]);
  assert.equal(await projectInventoryDetails(deps,100),1);
  assert.equal(await projectInventoryDetails(deps,100),0);
  assert.deepEqual((await db.query('SELECT listing_id FROM yad2_dataset')).rows,[{listing_id:'test123'}]);
 }finally{await db.close()}
});
test('OVER city validation rejects malformed, partial and cross-city responses',async()=>{
 const original=globalThis.fetch;
 try {
  globalThis.fetch=async()=>new Response(JSON.stringify({success:true,result:{total:1,records:[{settlement_code:'7400',first_seen:'2026-09-18T00:00:00Z'}]}}));
  await assert.rejects(fetchCityPage('4000',0,Date.now()+15000),/City\/source/);
  globalThis.fetch=async()=>new Response(JSON.stringify({success:true,result:{total:100,records:[]}}));
  await assert.rejects(fetchCityPage('4000',0,Date.now()+15000),/incomplete/);
  await assert.rejects(fetchCityPage('5000',0,Date.now()+15000),/out-of-scope/);
 }finally{globalThis.fetch=original}
});
