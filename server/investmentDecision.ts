import {PLAN_EVIDENCE_ROWS_SQL,summarizeStatutoryPlanning} from './statutoryPlanning.js';
/** Read-only decision intelligence: research context, never a score or valuation. */
export const AREA_DECISION_CONTEXT_QUERY = `SELECT n.id::text neighborhood_id,n.name_he,c.name_he city,n.is_focus,to_jsonb(p) population_profile,p22.population population_2022,p22.statistical_area_count statistical_areas_2022,to_jsonb(m) market,to_jsonb(i) inventory,(${PLAN_EVIDENCE_ROWS_SQL}) planning_rows,(SELECT jsonb_build_object('state',h.quality_state,'last_success_at',h.last_success_at,'last_checked_at',h.last_checked_at,'city_readiness',CASE WHEN s.city_code IS NULL THEN 'unknown' WHEN s.last_success_at IS NULL THEN 'historical_only_unverified_sync' ELSE 'city_sync_observed' END,'city_last_success_at',s.last_success_at,'city_last_attempt_at',s.last_attempt_at) FROM edge_over_source_health_v1 h LEFT JOIN edge_over_city_sync_state s ON s.city_code=c.settlement_code WHERE h.dataset_id='fd06f5ae-8a4f-4120-b275-8a514ad23499') closed_sales_source,
(SELECT COALESCE(jsonb_agg(jsonb_build_object('id',r.id,'source_id',r.source_id,'plan_number',r.plan_number,'project_name',r.project_name,'status',r.status,'existing_units',r.existing_units,'planned_units',r.planned_units,'additional_units',r.additional_units,'source_url',r.source_url,'observed_at',r.observed_at,'source_updated_at',r.source_updated_at)),'[]'::jsonb) FROM renewal_projects r WHERE r.neighborhood_id=n.id) renewal_rows,
(SELECT jsonb_build_object('records',count(*),'numbered_records',count(*) FILTER (WHERE nullif(btrim(q.plan_number),'') IS NOT NULL),'identified_plans',count(DISTINCT nullif(btrim(q.plan_number),'')),'status_records',count(*) FILTER (WHERE nullif(btrim(q.plan_number),'') IS NOT NULL AND nullif(btrim(q.status),'') IS NOT NULL),'unit_records',count(*) FILTER (WHERE nullif(btrim(q.plan_number),'') IS NOT NULL AND q.housing_units IS NOT NULL)) FROM planning_plans q WHERE q.neighborhood_id=n.id) planning,
(SELECT jsonb_build_object('records',count(*),'dated_records',count(*) FILTER (WHERE q.expected_completion IS NOT NULL)) FROM infrastructure_projects q WHERE q.neighborhood_id=n.id) infrastructure
FROM neighborhoods n JOIN cities c ON c.id=n.city_id
LEFT JOIN LATERAL (SELECT p.* FROM neighborhood_cbs_profiles p WHERE p.neighborhood_id=n.id ORDER BY p.observation_year DESC LIMIT 1)p ON true
LEFT JOIN neighborhood_cbs_profiles p22 ON p22.neighborhood_id=n.id AND p22.observation_year=2022
LEFT JOIN edge_research_area_metrics_v1 m ON m.neighborhood_id=n.id
LEFT JOIN edge_research_area_inventory_v1 i ON i.neighborhood_id=n.id
WHERE (($1::uuid IS NULL AND n.is_focus) OR n.id=$1::uuid) ORDER BY c.name_he,n.name_he`;
export const DECISION_VERSION='investment-context-v1';
const finite=(v:any):number|null=>v===null||v===undefined||v===''||typeof v==='boolean'||!Number.isFinite(Number(v))?null:Number(v);
const positive=(v:any)=>{const n=finite(v);return n!==null&&n>0?n:null};
const whole=(v:any)=>{const n=finite(v);return n!==null&&Number.isInteger(n)&&n>=0?n:null};
const pct=(v:any)=>{const n=finite(v);return n!==null&&n>=0&&n<=100?n:null};
const round=(v:number,d=1)=>Number(v.toFixed(d));
const clean=(x:any)=>typeof x==='string'?x.trim().replace(/\s+/g,' '):'';
const link=(x:any)=>{try{const u=new URL(String(x));return u.protocol==='https:'&&!u.username&&!u.password?u.href:null}catch{return null}};
const iso=(x:any)=>{if(!x)return null;const d=new Date(x);return Number.isFinite(d.getTime())?d.toISOString().slice(0,10):null};
const fresh=(x:any,asOf:Date)=>{const d=iso(x);if(!d)return false;const age=(asOf.getTime()-new Date(d).getTime())/86400000;return age>=0&&age<=90};
const stageOf=(x:any)=>{
 const s=clean(x).replace(/\s*-\s*/g,' ').replace(/\s+/g,' ');
 return ({'תכנון ראשוני':'early','תכנון סטטוטורי':'statutory','תכנית מאושרת לפני מימוש':'approved','תכנית מאושרת אחרי רישוי':'licensed','תכנית מאושרת במימוש':'realization'} as Record<string,string>)[s]||'unknown';
};
const stages=['early','statutory','approved','licensed','realization','unknown'];
function consensus<T>(values:T[]):{value:T|null;conflict:boolean}{
 const distinct=[...new Set(values.filter(v=>v!==null&&v!==undefined&&v!==''))];
 return {value:distinct.length===1?distinct[0]:null,conflict:distinct.length>1};
}
export function summarizeRenewal(rows:any[]){
 const groups=new Map<string,any[]>(),unnumbered:any[]=[];
 for(const r of rows){
  const key=clean(r.plan_number).replace(/\s*([-\/])\s*/g,'$1');
  if(!key){unnumbered.push({name:clean(r.project_name),source_url:link(r.source_url),observed_at:iso(r.observed_at)});continue}
  groups.set(key,[...(groups.get(key)||[]),r]);
 }
 const plans=Array.from(groups.entries()).map(([plan_number,group])=>{
  const government=group.filter(r=>r.source_id==='urban_renewal_gov');
  const s=consensus(government.map(r=>stageOf(r.status)).filter(s=>s!=='unknown'));
  const e=consensus(government.map(r=>whole(r.existing_units))),p=consensus(government.map(r=>whole(r.planned_units))),a=consensus(government.map(r=>whole(r.additional_units)));
  const conflict=e.conflict||p.conflict||a.conflict||(e.value!=null&&p.value!=null&&p.value<e.value)||(e.value!=null&&p.value!=null&&a.value!=null&&p.value-e.value!==a.value);
  const source=government.map(r=>link(r.source_url)).find(Boolean)||null;
  const latest=government.map(r=>iso(r.observed_at)).filter(Boolean).sort().at(-1)||null;
  // Require a traceable official report, complete internally consistent counts and a nonconflicting known stage.
  const qualified=Boolean(source&&!conflict&&!s.conflict&&s.value&&e.value!=null&&p.value!=null&&a.value!=null&&p.value>0);
  return {plan_number,name:clean((government[0]||group[0]).project_name),stage:s.conflict?'unknown':s.value||'unknown',stage_conflict:s.conflict,unit_conflict:conflict,source_url:source||group.map(r=>link(r.source_url)).find(Boolean)||null,official_source:government.length>0,observed_at:latest,record_count:group.length,existing_units:e.value,planned_units:p.value,reported_additional_units:a.value,net_units:qualified?p.value!-e.value!:null};
 }).sort((a,b)=>a.plan_number.localeCompare(b.plan_number));
 const by_stage=stages.map(stage=>{const items=plans.filter(p=>p.stage===stage),units=items.filter(p=>p.net_units!=null);return {stage,count:items.length,qualified_count:units.length,net_units:units.length?units.reduce((s,p)=>s+p.net_units!,0):null}});
 const qualified=plans.filter(p=>p.net_units!=null);
 const advanced=qualified.filter(p=>['approved','licensed','realization'].includes(p.stage));
 return {raw_records:rows.length,distinct_numbered_plans:plans.length,duplicate_records:rows.length-unnumbered.length-plans.length,unnumbered_records:unnumbered.length,conflicting_plans:plans.filter(p=>p.unit_conflict||p.stage_conflict).length,qualified_plan_count:qualified.length,net_units:qualified.length?qualified.reduce((s,p)=>s+p.net_units!,0):null,advanced_qualified_count:advanced.length,advanced_net_units:advanced.length?advanced.reduce((s,p)=>s+p.net_units!,0):null,by_stage,plans,unnumbered};
}
export function normalizeAreaDecision(raw:any,asOf=new Date()){
 const p=raw.population_profile,m=raw.market,i=raw.inventory,pl=raw.planning,inf=raw.infrastructure;
 const population=positive(p?.population),baseline=positive(raw.population_2022),year=whole(p?.source_evidence?.population_reference_year),censusYear=whole(p?.source_evidence?.demographics_reference_year);
 const comparable=population!=null&&baseline!=null&&year===2024&&positive(p?.statistical_area_count)!=null&&whole(p?.statistical_area_count)===whole(raw.statistical_areas_2022);
 const populationContext=p?{population:year?population:null,year,baseline_population:comparable?Math.round(baseline!):null,baseline_year:comparable?2022:null,population_delta:comparable?Math.round(population!-baseline!):null,growth_pct:comparable?round((population!/baseline!-1)*100,2):null,annualized_growth_pct:comparable?round((Math.sqrt(population!/baseline!)-1)*100,2):null,census_year:censusYear,renter_share_pct:censusYear?pct(p.renter_households_pct):null,owner_share_pct:censusYear?pct(p.owner_households_pct):null,household_size:censusYear?positive(p.average_household_size):null,employment_pct:censusYear?pct(p.employment_pct):null,academic_share_pct:censusYear?pct(p.academic_certificate_pct):null,statistical_areas:whole(p.statistical_area_count),quality:p.profile_quality||'unknown',safe_for_score:p.safe_for_score===true,source_labels:Array.isArray(p.source_evidence?.sources)?p.source_evidence.sources:[],mapping_sources:(Array.isArray(p.source_evidence?.crosswalk_evidence)?p.source_evidence.crosswalk_evidence:[]).map((x:any)=>({name:x.source_evidence?.source_name||'מקור שיוך',url:link(x.source_evidence?.source_url)})),calculated_at:iso(p.calculated_at)}:null;
 const market=m?{count_12m:whole(m.transaction_count_12m),count_36m:whole(m.transaction_count_36m),median_price_sqm:positive(m.median_price_sqm_12m),p25_price_sqm:positive(m.p25_price_sqm_12m),p75_price_sqm:positive(m.p75_price_sqm_12m),price_change_1y_pct:finite(m.price_change_1y),latest_deal_date:iso(m.latest_deal_date),fresh:fresh(m.latest_deal_date,asOf)&&m.data_quality!=='stale',pool:m.comparison_pool||null,quality:m.data_quality||null,sample_confidence:m.sample_confidence||null}:null;
 const inventory=i?{sale_discovered:whole(i.sale_discovered),sale_verified:whole(i.sale_verified),rent_discovered:whole(i.rent_discovered),rent_verified:whole(i.rent_verified),indicative_rent:positive(i.indicative_discovered_rent),rent_sample:whole(i.indicative_rent_sample),latest_rent_retrieval:iso(i.latest_rent_retrieval)}:null;
 return {version:DECISION_VERSION,neighborhood_id:raw.neighborhood_id,name:raw.name_he,city:raw.city,as_of:iso(asOf),population:populationContext,market,inventory,statutory_planning:Array.isArray(raw.planning_rows)?summarizeStatutoryPlanning(raw.planning_rows,raw.city):null,closed_sales_source:raw.closed_sales_source?{state:raw.closed_sales_source.state||'unknown',last_success_at:iso(raw.closed_sales_source.last_success_at),last_checked_at:iso(raw.closed_sales_source.last_checked_at),city_readiness:raw.closed_sales_source.city_readiness||'unknown',city_last_success_at:iso(raw.closed_sales_source.city_last_success_at),city_last_attempt_at:iso(raw.closed_sales_source.city_last_attempt_at),coverage_verified:false}:null,renewal:summarizeRenewal(Array.isArray(raw.renewal_rows)?raw.renewal_rows:[]),planning:pl?{records:whole(pl.records),identified_plans:whole(pl.identified_plans),status_records:whole(pl.status_records),unit_records:whole(pl.unit_records),coverage:whole(pl.identified_plans)?'partial':'missing_identifiers'}:null,infrastructure:inf?{records:whole(inf.records),dated_records:whole(inf.dated_records),coverage:whole(inf.records)?'partial':'no_mapped_records'}:null};
}
export async function readAreaDecision(query:(sql:string,params:unknown[])=>Promise<any[]>,neighborhoodId:string|null){
 return (await query(AREA_DECISION_CONTEXT_QUERY,[neighborhoodId])).map(r=>normalizeAreaDecision(r));
}
export function buildCandidateDecision(row:any,area:any,research:any,rent:any,renewal:any[],evidence:any[],unavailable:string[],asOf=new Date()){
 const price=positive(row.price);
 const historical=research?.market_evidence;
 // Only canonical area without known conflict, or the existing independently labelled historical research area.
 const conflict=row.quality_flags?.includes('area_definition_conflict')===true;
 const reported=positive(row.area_sqm);
 const matches=evidence.filter(e=>e.source_kind==='indexed_listing'&&e.relation==='exact_listing_id'&&e.facts?.source_type==='exact_indexed_feed_listing'&&String(e.facts?.stable_listing_id)===String(row.listing_id)&&price!=null&&positive(e.facts?.asking_price_nis)===price&&positive(e.facts?.area_sqm)!=null&&link(e.source_url));
 const indexed=consensus(matches.map(e=>positive(e.facts.area_sqm)));
 const indexedConflict=indexed.conflict||(reported!=null&&indexed.value!=null&&reported!==indexed.value);
 const basis=conflict||indexedConflict?'conflict':reported!=null?'canonical_reported':indexed.value!=null?'indexed_unverified':null;
 const subjectArea=basis==='canonical_reported'?reported:basis==='indexed_unverified'?indexed.value:null;
 const indexedSource=matches.find(e=>positive(e.facts.area_sqm)===subjectArea);
 const askingSqm=row.market==='sale'&&price!=null&&subjectArea!=null?Math.round(price/subjectArea):null;
 const broad=area?.market,benchmark=broad?.count_12m>=10?positive(broad.median_price_sqm):null;
 const gap=askingSqm!=null&&benchmark!=null?round((askingSqm/benchmark-1)*100):null;
 const compCount=whole(row.comp_count);
 const salesFresh=compCount!==null&&compCount>=5&&fresh(row.latest_comp_date,asOf);
 const rentVerified=!unavailable.includes('rent')&&rent?.rent_pool==='verified_asking'&&positive(rent?.median_rent)!=null&&Number(rent?.rent_sample_count)>=3;
 const exactRenewal=!unavailable.includes('renewal')&&renewal.some(p=>p.relation==='exact_address_record_verified');
 const checks:{key:string;tab:string}[]=[];
 if(row.verified_live!==true)checks.push({key:'verify_listing',tab:'research'});
 if(subjectArea==null||basis==='indexed_unverified')checks.push({key:'confirm_area',tab:'comps'});
 if(!salesFresh)checks.push({key:'refresh_sales',tab:'comps'});
 if(!rentVerified)checks.push({key:'verify_rent',tab:'finance'});
 if(!exactRenewal)checks.push({key:'verify_renewal_if_thesis',tab:'renewal'});
 checks.push({key:'verify_rights_budget',tab:'finance'});
 return {version:DECISION_VERSION,subject_area:subjectArea,area_basis:basis,area_source_url:basis==='indexed_unverified'?link(indexedSource?.source_url):null,area_observed_on:basis==='indexed_unverified'?iso(indexedSource?.facts?.observed_on):null,asking_price_sqm:askingSqm,broad_historical_median:benchmark,broad_gap_pct:gap,broad_sample_count:broad?.count_12m??null,broad_sample_date:broad?.latest_deal_date??null,broad_fresh:broad?.fresh??false,comp_count:compCount,comp_date:iso(row.latest_comp_date),matched_sales_fresh:salesFresh,historical_research_area:conflict?null:positive(historical?.research_area),historical_research_area_basis:historical?.area_basis??null,rent_evidence_ready:rentVerified,exact_renewal:exactRenewal,checks};
}
