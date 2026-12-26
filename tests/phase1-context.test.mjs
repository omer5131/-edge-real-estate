import test from 'node:test';
import assert from 'node:assert/strict';
import {buildValuationFromRows} from '../.server-test/server/valuationContext.js';
import {buildActiveMarketFromRows} from '../.server-test/server/activeMarketContext.js';
import {buildAreaIntelligenceFromRows} from '../.server-test/server/areaContext.js';
import {assetIdentityFromListing} from '../.server-test/server/assetContext.js';
import {buildPlanningContext} from '../.server-test/server/planningContext.js';
import {classifySourceUrl,normalizeConfidence} from '../.server-test/server/contracts/investmentContext.js';

const listing={
  id:'11111111-1111-1111-1111-111111111111',
  source_id:'yad2_sale',
  canonical_address:'דרייפוס 25',
  neighborhood_id:'22222222-2222-2222-2222-222222222222',
  property_id:null,building_id:null,
  area_sqm:100,rooms:4,floor:3,asking_price_ils:1700000,
  last_seen_at:'2026-10-03T12:00:00Z'
};

test('valuation v2 collapses duplicate sale fingerprints and keeps rejected candidates',()=>{
  const rows=[
    {transaction_id:'a',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'דרייפוס 25',deal_date:'2026-01-01',sale_price_nis:1800000,area_sqm:100,rooms:4,floor:3,price_per_sqm:18000},
    {transaction_id:'dup',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'דרייפוס 25',deal_date:'2026-01-01',sale_price_nis:1800000,area_sqm:100,rooms:4,floor:3,price_per_sqm:18000},
    {transaction_id:'b',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'דרייפוס 31',deal_date:'2025-11-01',sale_price_nis:1760000,area_sqm:98,rooms:4,floor:2,price_per_sqm:17959},
    {transaction_id:'c',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'דרך צרפת 2',deal_date:'2025-10-01',sale_price_nis:1900000,area_sqm:102,rooms:4,floor:4,price_per_sqm:18627},
    {transaction_id:'weak',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'רחוב אחר 99',deal_date:'2021-01-01',sale_price_nis:800000,area_sqm:35,rooms:1,floor:10,price_per_sqm:22857}
  ];
  const out=buildValuationFromRows(listing,rows);
  assert.equal(out.comparables.filter(x=>x.transactionId==='a'||x.transactionId==='dup').length,1);
  assert.ok(out.comparables.some(x=>x.selected===false));
  assert.equal(out.comparables.find(x=>x.transactionId==='a')?.relation,'same_building');
  assert.ok(out.valuation.baseNis);
  assert.equal(out.evidence.modelVersion,'valuation-v2');
});

test('valuation stays provisional with sparse comparable evidence',()=>{
  const out=buildValuationFromRows(listing,[{transaction_id:'a',source_id:'tax',neighborhood_id:listing.neighborhood_id,address_text:'דרייפוס 25',deal_date:'2026-01-01',sale_price_nis:1800000,area_sqm:100,rooms:4,floor:3,price_per_sqm:18000}]);
  assert.equal(out.evidence.status,'provisional');
  assert.equal(out.evidence.sampleSize,1);
});

test('active market stays provisional when inventory is sparse',()=>{
  const out=buildActiveMarketFromRows(listing,[{id:'x',source_id:'yad2_sale',canonical_address:'דרייפוס 27',asking_price_nis:1750000,area_sqm:100,rooms:4,floor:2,last_seen_at:'2026-10-03T00:00:00Z'}]);
  assert.equal(out.evidence.status,'provisional');
  assert.equal(out.summary.inventoryCount,1);
});

test('asset identity works without building identity',()=>{
  const out=assetIdentityFromListing({...listing,address:'דרייפוס 25',city_id:'c',city:'חיפה',neighborhood:'קריית שפרינצק'});
  assert.equal(out.buildingId,null);
  assert.equal(out.neighborhoodId,listing.neighborhood_id);
  assert.equal(out.identityEvidence.status,'supported');
  assert.ok(out.identityEvidence.notes.some(x=>x.includes('building')));
});

test('missing neighborhood is explicit insufficient evidence, never zero confidence',()=>{
  const out=buildValuationFromRows({...listing,neighborhood_id:null},[]);
  assert.equal(out.evidence.status,'insufficient_evidence');
  assert.equal(out.evidence.confidence,null);
  assert.equal(out.valuation.baseNis,null);
});

test('provisional CBS profile remains provisional and not analytics-safe',()=>{
  const out=buildAreaIntelligenceFromRows({
    summary:{neighborhood_id:listing.neighborhood_id,neighborhood_slug:'kiryat-sprinzack',neighborhood_name:'קריית שפרינצק',city_name:'חיפה',transaction_count_12m:20,median_price_sqm_12m:18000,confidence_score:.8,updated_at:'2026-10-03T00:00:00Z'},
    cbs:{observation_year:2024,population:10000,mapping_confidence:.75,statistical_area_count:3,safe_for_score:false,calculated_at:'2026-10-03T00:00:00Z'},
    mappings:[{stat_area_code:'1',boundary_year:2022,overlap_ratio:1,mapping_method:'configured_crosswalk',mapping_confidence:.8,mapping_version:'v1',analytics_safe:false}],
    renewal:{count:1,planned_units:200},planning:{count:2,housing_units:400},infrastructure:{count:1}
  });
  assert.ok(out);
  assert.equal(out.population[0].evidence.status,'provisional');
  assert.equal(out.mapping.statisticalAreas[0].analyticsSafe,false);
  assert.equal(out.mapping.evidence.status,'provisional');
});

test('planning context exposes provenance and evidence state',()=>{
  const out=buildPlanningContext([{source_id:'urban_renewal_gov',observed_at:'2026-10-01T00:00:00Z'}],[{source_id:'xplan',observed_at:'2026-10-02T00:00:00Z'}],[]);
  assert.equal(out.evidence.status,'provisional');
  assert.deepEqual(new Set(out.evidence.sourceIds),new Set(['urban_renewal_gov','xplan']));
  assert.equal(out.evidence.sampleSize,2);
});


test('evidence confidence is normalized to a 0-1 scale',()=>{
  assert.equal(normalizeConfidence(43.75),.4375);
  assert.equal(normalizeConfidence(.88),.88);
  assert.equal(normalizeConfidence(140),1);
  const out=buildAreaIntelligenceFromRows({
    summary:{neighborhood_id:listing.neighborhood_id,neighborhood_slug:'x',neighborhood_name:'X',city_name:'Y',transaction_count_12m:10,median_price_sqm_12m:18000,comparison_pool:'archive',latest_deal_date:'2026-07-01',data_quality:'stale',sample_confidence:'high'},
    cbs:{mapping_confidence:43.75,safe_for_score:false,observation_year:2022},mappings:[],renewal:{count:0},planning:{count:0},infrastructure:{count:0}
  });
  // The live historical market view exposes categorical sample_confidence, not a numeric probability.
  assert.equal(out.market[0].evidence.confidence,null);
  assert.equal(out.market[0].evidence.status,'provisional');
  assert.equal(out.market[0].evidence.observedAt,'2026-07-01');
  assert.deepEqual(out.market[0].evidence.sourceIds,['over_tax_archive']);
  assert.equal(out.population[0].evidence.confidence,.4375);
  assert.equal(out.population[0].evidence.status,'provisional');
});

test('three otherwise similar active listings remain provisional',()=>{
  const rows=[1,2,3].map((i)=>({id:'p'+i,source_id:'yad2_sale',canonical_address:'דרייפוס '+(25+i),asking_price_nis:1700000+i*10000,area_sqm:100,rooms:4,floor:3,snapshot_count:2,observed_span_days:2,last_seen_at:'2026-10-03T00:00:00Z'}));
  const out=buildActiveMarketFromRows(listing,rows);
  assert.equal(out.summary.inventoryCount,3);
  assert.equal(out.evidence.status,'provisional');
});

test('active market rejects materially different size before scoring',()=>{
  const out=buildActiveMarketFromRows({...listing,area_sqm:115},[
    {id:'small',source_id:'yad2_sale',canonical_address:'דרך צרפת',asking_price_nis:980000,area_sqm:52,rooms:2.5,floor:2,last_seen_at:'2026-10-03T00:00:00Z'},
    {id:'fit',source_id:'yad2_sale',canonical_address:'דרייפוס 27',asking_price_nis:1780000,area_sqm:110,rooms:4,floor:2,last_seen_at:'2026-10-03T00:00:00Z'}
  ]);
  assert.equal(out.summary.inventoryCount,1);
  assert.ok(out.rejectedListings.find(x=>x.listingId==='small')?.reasons.includes('area_outside_25pct_band'));
});

test('DOM is unknown until there is an observed lifecycle',()=>{
  const out=buildActiveMarketFromRows(listing,[
    {id:'single',source_id:'yad2_sale',canonical_address:'דרייפוס 27',asking_price_nis:1750000,area_sqm:100,rooms:4,floor:2,snapshot_count:1,observed_span_days:0,days_on_market:0,last_seen_at:'2026-10-03T00:00:00Z'}
  ]);
  assert.equal(out.listings[0].daysOnMarket,null);
  assert.equal(out.listings[0].priceReductions,null);
  assert.equal(out.summary.medianDaysOnMarket,null);
});

test('source URL provenance distinguishes item from search pages',()=>{
  assert.equal(classifySourceUrl('https://www.yad2.co.il/realestate/item/abc'),'item');
  assert.equal(classifySourceUrl('https://www.yad2.co.il/realestate/forsale?city=4000'),'search');
  assert.equal(classifySourceUrl(null),'unknown');
});


// Regression: collected detail evidence is useful as an asking observation, not a live/closed rent.
test('processed rental details complement discovery without promoting verified evidence',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {readFile}=await import('node:fs/promises');
 const db=new PGlite();
 try {
  await db.exec(`CREATE TABLE edge_listing_screening_v1(market text,listing_id text,neighborhood_id text,area_sqm numeric,rooms numeric,price numeric,url text,source_url_kind text,verified_live boolean,inventory_state text,property_fields jsonb,collected_at timestamptz,source_observed_at timestamptz);
  CREATE TABLE yad2_source_records(market text,listing_id text,state text,provider text,context jsonb,payload jsonb,collected_at timestamptz);
  INSERT INTO edge_listing_screening_v1 VALUES ('sale','sale','n',70,3,1600000,'https://example.test/s','item',false,'discovery','{"property_type":"דירה"}',now(),NULL);
  INSERT INTO edge_listing_screening_v1 SELECT 'rent',id,'n',70,3,4000,'https://example.test/'||id,'item',false,kind,'{"property_type":"דירה"}',now(),NULL FROM (VALUES ('d1','discovery'),('d2','discovery'),('d3','discovery'),('d4','discovery'),('good','processed'),('old','processed'),('bad-price','processed'),('pending','processed'),('search','processed'),('wrong-price','processed')) t(id,kind);
  INSERT INTO yad2_source_records SELECT 'rent',id,'processed',provider,ctx::jsonb,pay::jsonb,now()-age*interval '1 day' FROM (VALUES ('good','agent-browser','{"detail_verified":true,"verification_pending":false}','{"price":4000}',0),('old','agent-browser','{"detail_verified":true}','{"price":4000}',31),('bad-price','agent-browser','{"detail_verified":true}','{"price":"bad"}',0),('pending','agent-browser','{"detail_verified":true,"verification_pending":true}','{"price":4000}',0),('search','web-search','{"detail_verified":true}','{"price":4000}',0),('wrong-price','agent-browser','{"detail_verified":true}','{"price":5000}',0)) t(id,provider,ctx,pay,age);`);
  await db.exec(await readFile(new URL('../db/20261226_rent_processed_evidence.sql',import.meta.url),'utf8'));
  const {rows:[row]}=await db.query("SELECT rent_pool,rent_sample_count,median_rent,latest_observation,examples FROM edge_candidate_rent_context_v1 WHERE listing_id='sale'");
  assert.equal(row.rent_pool,'discovery_asking');assert.equal(row.rent_sample_count,5);assert.equal(Number(row.median_rent),4000);assert.equal(row.latest_observation,null);assert.ok(row.examples.some(x=>x.id==='good'));assert.ok(row.examples.every(x=>x.verified_live===false));
 } finally {await db.close();}
});


test('old but recently detail-observed ads remain discovery evidence; stale or wrong-city rows do not',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {readFile}=await import('node:fs/promises');
 const sql=await readFile(new URL('../db/20261226_inventory_observed_research.sql',import.meta.url),'utf8');
 const guard=sql.match(/WHERE (\(d\.state = 'awaiting_detail'::text OR .*?\)\)\) AND) \(d\.scope_id/s)?.[1];
 // Exercise exactly the SQL predicate in the migration, without replaying the whole scoring schema.
 const begin=sql.indexOf("WHERE (d.state = 'awaiting_detail'::text OR");
 const end=sql.indexOf(' AND (d.scope_id',begin);
 assert.ok(begin>=0&&end>begin);
 const predicate=sql.slice(begin+6,end);
 const db=new PGlite();
 try{
  await db.exec(`CREATE TABLE fixture(id text,state text,provider text,context jsonb,payload jsonb,reason text,collected_at timestamptz);
  INSERT INTO fixture VALUES
 ('old','filtered','agent-browser','{"detail_verified":true,"oldest":"2026-11-26","config":{"city_names":["נתניה"]}}','{"city":"נתניה","published_at":"2026-11-01"}','outside_publication_window_or_city',now()),
 ('wrong-city','filtered','agent-browser','{"detail_verified":true,"oldest":"2026-11-26","config":{"city_names":["נתניה"]}}','{"city":"חיפה","published_at":"2026-11-01"}','outside_publication_window_or_city',now()),
 ('stale','filtered','agent-browser','{"detail_verified":true,"oldest":"2026-11-26","config":{"city_names":["נתניה"]}}','{"city":"נתניה","published_at":"2026-11-01"}','outside_publication_window_or_city',now()-interval '31 days'),
 ('search','filtered','web-search','{"detail_verified":true,"oldest":"2026-11-26","config":{"city_names":["נתניה"]}}','{"city":"נתניה","published_at":"2026-11-01"}','outside_publication_window_or_city',now()),
 ('pending','awaiting_detail','web-search','{}','{}',NULL,now()),
 ('invalid','filtered','agent-browser','{"detail_verified":true,"oldest":"2026-11-26","config":{"city_names":["נתניה"]}}','{"city":"נתניה","published_at":"2026-11-01"}','invalid_source_record',now());`);
  const {rows}=await db.query('SELECT d.id FROM fixture d JOIN fixture r USING(id) WHERE '+predicate+' ORDER BY d.id');
  assert.deepEqual(rows.map(r=>r.id),['old','pending']);
  assert.ok(sql.includes("false AS verified_live"));
 }finally{await db.close()}
});
