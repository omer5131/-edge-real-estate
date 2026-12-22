import assert from 'node:assert/strict';
import test from 'node:test';
import {parseXplanAttributes,summarizeStatutoryPlanning} from '../.server-test/server/statutoryPlanning.js';
import {normalizeAreaDecision} from '../.server-test/server/investmentDecision.js';
import {buildPlanningContext} from '../.server-test/server/planningContext.js';
import {buildAreaIntelligenceFromRows} from '../.server-test/server/areaContext.js';
const raw={mp_id:3000381659,pl_number:'304-0363119',pl_name:'תוכנית לדוגמה',internet_short_status:'פרסום אישור',station_desc:'אישור',ja_concat:'חיפה',jurstiction_area_name:'חיפה',pl_url:'https://mavat.iplan.gov.il/SV4/1/3000381659/310',last_update_date:1543881600000,quantity_delta_120:8,pq_authorised_quantity_120:12};
const row=(attr=raw,opts={})=>({id:'test',source_id:'xplan',source_plan_id:'1:fixture',attributes:attr,legacy_assigned:true,geometry_relation:'intersects',observed_at:'2026-10-04',raw_record_id:1,...opts});
test('XPLAN attributes normalize lower and uppercase official keys without inventing housing units',()=>{
 const p=parseXplanAttributes(raw);assert.equal(p.identity,'3000381659');assert.equal(p.plan_number,'304-0363119');assert.equal(p.name,'תוכנית לדוגמה');assert.equal(p.status,'פרסום אישור');assert.equal(p.housing_units,null);assert.match(p.source_updated_at,/2018-12-04/);assert.match(p.source_url,/mavat.iplan.gov.il/);
 assert.equal(parseXplanAttributes({PL_NUMBER:'408-0000001',PL_NAME:'Upper',STATUS:'old',HOUSING_UNITS:'20'}).housing_units,20);assert.equal(parseXplanAttributes({pl_url:'https://evil.example/plan'}).source_url,null);assert.equal(parseXplanAttributes({quantity_delta_120:0}).housing_units,null);
});
test('prior large-envelope mapping is not membership; only actual intersection and source jurisdiction are shown',()=>{
 const r=summarizeStatutoryPlanning([row(),row({...raw,pl_number:'304-0000002'},{geometry_relation:'outside_bbox'}),row({...raw,pl_number:'304-0000003'},{geometry_relation:'invalid_geometry'}),row({...raw,pl_number:'304-0000004',ja_concat:'חוף השרון',jurstiction_area_name:'חוף השרון'}),row({...raw,pl_number:'304-0000005',ja_concat:'חיפה,נתניה',jurstiction_area_name:'נתניה'}),row({...raw,pl_number:'304-0000006',ja_concat:null,jurstiction_area_name:null}),row({...raw,pl_number:'304-0000007'},{legacy_assigned:false})],'חיפה');
 assert.equal(r.legacy_records,6);assert.equal(r.legacy_spatial_excluded,2);assert.equal(r.local_plan_count,2);assert.equal(r.regional_plan_count,1);assert.equal(r.unconfirmed_jurisdiction_records,2);assert.ok(r.plans.every(p=>p.relation==='intersects_neighborhood_boundary_only'));assert.equal(r.plans.find(p=>p.plan_number==='304-0000007').scope,'local');
});
test('deduplicates and treats conflicting status and terminal ambiguities conservatively',()=>{
 const r=summarizeStatutoryPlanning([row(),row({...raw,internet_short_status:'פרסום הפקדה'},{id:'duplicate'}),row({...raw,pl_number:'304-0000002',internet_short_status:'סיום טיפול'}),row({...raw,pl_number:'304-0000003',internet_short_status:'דחיית תכנית'})],'חיפה');
 assert.equal(r.local_plan_count,3);assert.equal(r.plans.find(p=>p.plan_number===raw.pl_number).status_conflict,true);assert.equal(r.plans.find(p=>p.plan_number===raw.pl_number).stage,'unknown');assert.equal(r.local_stage_counts.find(s=>s.stage==='rejected_reported').count,1);assert.equal(r.local_stage_counts.find(s=>s.stage==='approved_reported').count,0);
 assert.equal(summarizeStatutoryPlanning([],'חיפה').coverage,'no_qualified_spatial_context');
});
test('area source health explicitly preserves missing city sync, stale archive and planning context',()=>{
 const s=normalizeAreaDecision({city:'חיפה',planning_rows:[row()],closed_sales_source:{state:'authorization_or_access_required',last_success_at:'2026-11-07',city_readiness:'historical_only_unverified_sync',city_last_success_at:null}},new Date('2026-12-22'));
 assert.equal(s.statutory_planning.local_plan_count,1);assert.equal(s.closed_sales_source.last_success_at,'2026-11-07');assert.equal(s.closed_sales_source.city_last_success_at,null);assert.equal(s.closed_sales_source.coverage_verified,false);
 assert.equal(normalizeAreaDecision({}).statutory_planning,null);assert.equal(normalizeAreaDecision({}).closed_sales_source,null);
 const legacy=buildPlanningContext([],s.statutory_planning.plans,[]);
 assert.equal(legacy.evidence.status,'provisional');assert.equal(legacy.evidence.confidence,null);
 const area=buildAreaIntelligenceFromRows({identity:{neighborhood_id:'test',name_he:'test',city_name:'חיפה'},planning:{count:1,housing_units:null}});
 assert.equal(area.planning[0].evidence.status,'provisional');assert.equal(area.planning[1].value,null);
});
