import assert from 'node:assert/strict';
import {test} from 'node:test';
import {normalizeAreaDecision,summarizeRenewal,buildCandidateDecision} from '../.server-test/server/investmentDecision.js';
const asOf=new Date('2026-12-22T12:00:00Z');
const official=(plan_number,status='תכנית מאושרת לפני מימוש',existing_units=20,planned_units=100,additional_units=80)=>({plan_number,status,existing_units,planned_units,additional_units,source_id:'urban_renewal_gov',source_url:'https://example.com/plan',observed_at:'2026-12-22'});
test('renewal investor: duplicate plan identity and inconsistent unit counts do not inflate supply',()=>{
 const a=official('410-0000001'),b=official('410-0000002','תכנון סטטוטורי',995,3399,3444),c=official('410-0000003','תכנית מאושרת -  אחרי רישוי',10,50,40);
 const r=summarizeRenewal([a,{...a,observed_at:'2026-12-20'},b,c,{project_name:'unidentified initiative'}]);
 assert.equal(r.distinct_numbered_plans,3);assert.equal(r.duplicate_records,1);assert.equal(r.unnumbered_records,1);assert.equal(r.net_units,120);assert.equal(r.advanced_net_units,120);assert.equal(r.conflicting_plans,1);assert.equal(r.by_stage.find(s=>s.stage==='licensed').count,1);
 assert.equal(summarizeRenewal([a,{...a,planned_units:90}]).net_units,null);
 assert.equal(summarizeRenewal([a,{...a,status:'תכנון סטטוטורי'}]).net_units,null);
 assert.equal(summarizeRenewal([{...a,source_url:null}]).net_units,null);
 assert.equal(summarizeRenewal([]).net_units,null);
});
test('area buyer: explicitly dated provisional demographics, stale market, unknown planned capacity',()=>{
 const area=normalizeAreaDecision({population_profile:{population:10200,statistical_area_count:3,safe_for_score:false,profile_quality:'provisional',renter_households_pct:40,source_evidence:{population_reference_year:2024,demographics_reference_year:2022}},population_2022:'10000',statistical_areas_2022:3,market:{transaction_count_12m:40,median_price_sqm_12m:20000,latest_deal_date:'2026-07-09'},planning:{records:'87',identified_plans:0},infrastructure:{records:0}},asOf);
 assert.equal(area.population.growth_pct,2);assert.equal(area.population.population_delta,200);assert.equal(area.population.census_year,2022);assert.equal(area.population.safe_for_score,false);assert.equal(area.market.fresh,false);assert.equal(area.planning.coverage,'missing_identifiers');assert.equal(area.infrastructure.coverage,'no_mapped_records');
 assert.equal(normalizeAreaDecision({population_profile:{population:100,statistical_area_count:2,source_evidence:{population_reference_year:2024}},population_2022:80,statistical_areas_2022:1},asOf).population.growth_pct,null);
 assert.equal(normalizeAreaDecision({},asOf).population,null);
});
const row={market:'sale',listing_id:'test-a',price:1570000,area_sqm:null,comp_count:0,verified_live:false,quality_flags:[]};
const area={market:{median_price_sqm:30000,count_12m:30,latest_deal_date:'2026-07-09',fresh:false}};
const exact={source_kind:'indexed_listing',relation:'exact_listing_id',source_url:'https://example.com/feed',facts:{source_type:'exact_indexed_feed_listing',stable_listing_id:'test-a',asking_price_nis:1570000,area_sqm:80,observed_on:'2026-12-22'}};
test('value hunter: usable but unverified exact listing evidence and no verified discount',()=>{
 const b=buildCandidateDecision(row,area,null,null,[],[exact],[],asOf);
 assert.equal(b.asking_price_sqm,19625);assert.equal(b.area_basis,'indexed_unverified');assert.equal(b.broad_gap_pct,-34.6);assert.equal(b.broad_fresh,false);assert.equal(b.matched_sales_fresh,false);assert.ok(b.checks.some(c=>c.key==='confirm_area'));
 for(const e of [{...exact,relation:'address_attributes_match'},{...exact,facts:{...exact.facts,stable_listing_id:'other'}},{...exact,facts:{...exact.facts,asking_price_nis:1700000}}])assert.equal(buildCandidateDecision(row,area,null,null,[],[e],[],asOf).asking_price_sqm,null);
 assert.equal(buildCandidateDecision(row,area,null,null,[],[exact,{...exact,facts:{...exact.facts,area_sqm:70}}],[],asOf).asking_price_sqm,null);
 assert.equal(buildCandidateDecision({...row,area_sqm:70,quality_flags:['area_definition_conflict']},area,null,null,[],[],[],asOf).asking_price_sqm,null);
 assert.equal(buildCandidateDecision({...row,area_sqm:70},area,null,null,[],[exact],[],asOf).asking_price_sqm,null);
 assert.equal(buildCandidateDecision(row,{market:{...area.market,count_12m:4}},null,null,[],[exact],[],asOf).broad_gap_pct,null);
});
test('cash flow investor: rent and renewal cannot be inferred from area records',()=>{
 const r=buildCandidateDecision({...row,area_sqm:80},area,null,{rent_pool:'discovered_asking',median_rent:3500,rent_sample_count:10},[{relation:'neighborhood_context_only'}],[],[],asOf);
 assert.equal(r.rent_evidence_ready,false);assert.equal(r.exact_renewal,false);assert.ok(r.checks.some(c=>c.key==='verify_rent'));assert.ok(r.checks.some(c=>c.key==='verify_renewal_if_thesis'));
 assert.equal(buildCandidateDecision(row,area,null,{rent_pool:'verified_asking',median_rent:3500,rent_sample_count:3},[{relation:'exact_address_record_verified'}],[],['renewal','rent'],asOf).exact_renewal,false);
});
