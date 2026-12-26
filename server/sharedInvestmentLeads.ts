// Research order, not a purchase score. Shared historical cohorts never establish current value/availability.
export const SHARED_INVESTMENT_LEADS_QUERY = `WITH inventory AS MATERIALIZED (
 SELECT g.*,c.name_he AS canonical_city,w.review_state,
 ((CASE WHEN COALESCE(y.data->>'built_area_sqm',src.payload->>'built_area_sqm','') ~ '^[0-9]{1,3}([.][0-9]{1,2})?$' THEN abs(COALESCE(y.data->>'built_area_sqm',src.payload->>'built_area_sqm')::numeric-g.area_sqm)>=greatest(3,g.area_sqm*0.05) ELSE false END) OR EXISTS(SELECT 1 FROM edge_reviewed_research_measurements_v1 m WHERE m.market=g.market AND m.listing_id=g.listing_id AND m.city=g.city AND m.address=g.address AND m.reported_total_sqm=g.area_sqm AND m.price=g.price AND m.rooms=g.rooms AND m.floor IS NOT DISTINCT FROM COALESCE(y.floor,src.payload->>'floor') AND abs(m.built_sqm-g.area_sqm)>=greatest(3,g.area_sqm*0.05))) IS TRUE AS area_conflict,
 ((y.status='active' AND EXISTS(SELECT 1 FROM edge_yad2_observations o WHERE o.market=g.market AND o.listing_id=g.listing_id AND o.observation_kind='live_detail' AND o.source_observed_at=y.last_seen_at AND o.source_observed_at BETWEEN now()-interval '7 days' AND now() AND o.evidence->>'identity_verified'='true' AND o.evidence->>'active_verified'='true' AND NULLIF(trim(o.evidence->>'license_reference'),'') IS NOT NULL)) IS TRUE) AS availability_verified
 FROM edge_shared_listing_enrichment_v1 g JOIN cities c ON c.id=g.city_id
 LEFT JOIN yad2_dataset y USING(market,listing_id) LEFT JOIN yad2_source_records src USING(market,listing_id) LEFT JOIN edge_candidate_workbench w USING(market,listing_id)
 WHERE g.market='sale' AND (g.source_state='awaiting_detail' AND y.listing_id IS NULL OR y.status='active')
 AND w.review_state IS DISTINCT FROM 'rejected' AND g.property_type IN ('דירה','apartment')
 AND ($1='' OR c.name_he=$1)
), filtered AS MATERIALIZED (
 SELECT i.*,CASE WHEN NOT i.area_conflict THEN i.indicative_historical_gap_pct END AS safe_gap_pct,CASE WHEN NOT i.area_conflict AND i.cohort_key=i.sales_cohort AND i.sales_sample_count>=5 AND i.p25_pp_sqm>0 AND i.price>0 AND i.area_sqm>0 THEN round((100*(1-i.price/(i.area_sqm*i.p25_pp_sqm)))::numeric,2) END AS conservative_gap_pct,
 CASE WHEN i.review_state='researching' THEN 0 WHEN i.review_state='watching' THEN 1 WHEN i.exact_address_project_count>0 THEN 2 WHEN NOT i.area_conflict AND i.indicative_historical_gap_pct>0 THEN 3 ELSE 4 END AS research_tier
 FROM inventory i WHERE ($2::numeric IS NULL OR i.price<=$2::numeric)
 AND (NOT $3::boolean OR i.neighborhood_id IN (SELECT id FROM neighborhoods WHERE is_focus))
 AND (NOT $4::boolean OR i.availability_verified)
 AND ($5::numeric IS NULL OR EXISTS(SELECT 1 FROM edge_candidate_rent_context_v1 r WHERE r.market=i.market AND r.listing_id=i.listing_id AND r.rent_pool='verified_asking' AND r.rent_sample_count>=5 AND r.illustrative_gross_yield_pct >= $5::numeric))
), ranked AS (
 SELECT f.*,CASE WHEN f.research_tier=0 THEN 'user_priority' WHEN f.research_tier=1 THEN 'saved' WHEN f.research_tier=2 THEN 'documented_address' WHEN f.conservative_gap_pct>0 THEN 'conservative_historical_signal' WHEN f.safe_gap_pct>0 THEN 'historical_signal' ELSE 'exploration' END AS reason,
 row_number() OVER(ORDER BY f.research_tier, (f.conservative_gap_pct>0) DESC NULLS LAST, f.conservative_gap_pct DESC NULLS LAST, f.safe_gap_pct DESC NULLS LAST,f.sales_sample_count DESC NULLS LAST,f.listing_id) AS research_order
 FROM filtered f
), page AS (SELECT market,listing_id,canonical_city AS city,neighborhood,address,price,rooms,area_sqm,source_url,availability_verified,reason,research_order,sales_context_level,sales_sample_count,latest_deal_date,recent_90d_count,safe_gap_pct AS indicative_historical_gap_pct,conservative_gap_pct,exact_address_project_count,indicative_observed_asking_rent,broad_asking_rent_context,CASE WHEN area_conflict THEN array_append(missing_layers,'area_definition_conflict') ELSE missing_layers END AS missing_layers,shared_fact_count FROM ranked ORDER BY research_order LIMIT 12), exploration AS (SELECT market,listing_id,canonical_city AS city,neighborhood,address,price,rooms,area_sqm,source_url,availability_verified,'exploration'::text AS reason,sales_context_level,sales_sample_count,latest_deal_date,recent_90d_count,safe_gap_pct AS indicative_historical_gap_pct,conservative_gap_pct,exact_address_project_count,indicative_observed_asking_rent,broad_asking_rent_context,CASE WHEN area_conflict THEN array_append(missing_layers,'area_definition_conflict') ELSE missing_layers END AS missing_layers,shared_fact_count FROM ranked WHERE safe_gap_pct IS NULL AND research_tier=4 AND listing_id NOT IN (SELECT listing_id FROM page) AND price>0 ORDER BY (address_key IS NOT NULL) DESC,(neighborhood_id IS NOT NULL) DESC,(cohort_key IS NOT NULL) DESC,listing_id LIMIT 3)
SELECT (SELECT coalesce(jsonb_agg(to_jsonb(page) ORDER BY research_order),'[]'::jsonb) FROM page) AS rows,(SELECT coalesce(jsonb_agg(to_jsonb(exploration)),'[]'::jsonb) FROM exploration) AS exploration,
 (SELECT jsonb_build_object('candidates',count(*),'historical_signals',count(*) FILTER(WHERE safe_gap_pct>0),'conservative_signals',count(*) FILTER(WHERE conservative_gap_pct>0),'fresh_sales',count(*) FILTER(WHERE sales_cohort=cohort_key AND recent_90d_count>=5),'verified_activity',count(*) FILTER(WHERE availability_verified),'unassessed',count(*) FILTER(WHERE safe_gap_pct IS NULL)) FROM filtered) AS summary`;
export type SharedLeadFilters={city:string;maxPrice:number|null;focusOnly:boolean;requireVerified:boolean;minYield:number|null};
export function parseSharedLeadFilters(q:Record<string,unknown>):SharedLeadFilters|null {
 const text=(v:unknown)=>typeof v==='string'?v:v==null?'':null;
 const city=text(q.city);if(city===null||!['','חיפה','נתניה','פתח תקווה'].includes(city))return null;
 const num=(v:unknown,max:number)=>{if(v==null||v==='')return null;if(typeof v!=='string'&&typeof v!=='number')return NaN;const n=Number(v);return Number.isFinite(n)&&n>=0&&n<=max?n:NaN};
 const maxPrice=num(q.maxPrice,50000000),minYield=num(q.minYield,50);
 const focus=text(q.focusOnly),verified=text(q.requireVerified);
 if(Number.isNaN(maxPrice)||Number.isNaN(minYield)||focus===null||verified===null||!['','true','false'].includes(focus)||!['','true','false'].includes(verified))return null;
 return {city,maxPrice,minYield,focusOnly:focus==='true',requireVerified:verified==='true'};
}
export async function readSharedInvestmentLeads(query:(sql:string,params:unknown[])=>Promise<any[]>,f:SharedLeadFilters){
 const [result]=await query(SHARED_INVESTMENT_LEADS_QUERY,[f.city,f.maxPrice,f.focusOnly,f.requireVerified,f.minYield]);
 if(!result||!Array.isArray(result.rows)||!result.summary)throw Error('shared_leads_unavailable');
 return {...result,coverage:'research_signals_not_purchase_recommendations',filters:f};
}
export const SHARED_GEO_DETAIL_QUERY = `SELECT g.*,(SELECT to_jsonb(r) FROM edge_candidate_external_rent_context_v1 r WHERE r.market=g.market AND r.listing_id=g.listing_id AND r.asking_rent_nis IS NOT NULL LIMIT 1) AS external_rent_context,COALESCE((SELECT jsonb_agg(to_jsonb(e) ORDER BY e.retrieved_at DESC,e.id DESC) FROM (SELECT DISTINCT e.* FROM edge_shared_geo_evidence e JOIN edge_shared_listing_geo_links_v1 k USING(city_id,geo_level,geo_key) WHERE k.market=$1 AND k.listing_id=$2 ORDER BY e.retrieved_at DESC,e.id DESC LIMIT 20)e),'[]'::jsonb) AS shared_evidence FROM edge_shared_listing_enrichment_v1 g WHERE g.market=$1 AND g.listing_id=$2`;
