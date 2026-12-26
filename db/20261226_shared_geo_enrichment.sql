CREATE OR REPLACE FUNCTION edge_geo_address_key_v1(a text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT CASE WHEN b ~ '^[א-תA-Za-z][א-תA-Za-z[:space:]''"׳״.-]{1,100} [0-9]{1,4}[א-תA-Za-z]?$' THEN b END FROM (SELECT lower(regexp_replace(trim(a),'[[:space:]]+',' ','g')) b) q
$$;
CREATE OR REPLACE FUNCTION edge_geo_street_key_v1(a text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT regexp_replace(edge_geo_address_key_v1(a),' [0-9]{1,4}[א-תA-Za-z]?$','')
$$;
CREATE OR REPLACE FUNCTION edge_geo_neighborhood_key_v1(a text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT lower(regexp_replace(replace(replace(a,'״',''),'"',''),'[[:space:][:punct:]]','','g'))
$$;
CREATE OR REPLACE VIEW edge_shared_listing_geo_v1 AS
WITH raw AS (
 SELECT r.market,r.listing_id,r.scope_id,r.state AS source_state,r.provider,
 COALESCE(y.city,d.city) AS city,COALESCE(y.neighborhood,d.neighborhood) AS neighborhood,
 COALESCE(y.address,d.address) AS address,COALESCE(y.price,d.price) AS price,COALESCE(y.rooms,d.rooms) AS rooms,COALESCE(y.area_sqm,d.area_sqm) AS area_sqm,
 COALESCE(y.data->>'property_type',r.payload->>'property_type') AS property_type,
 COALESCE(y.url,d.url) AS source_url,r.collected_at AS retrieved_at,s.config->'city_names' AS scope_cities
 FROM yad2_source_records r JOIN yad2_crawl_scopes s ON s.id=r.scope_id
 LEFT JOIN edge_yad2_discovery_references_v1 d ON d.market=r.market AND d.listing_id=r.listing_id
 LEFT JOIN yad2_dataset y ON y.market=r.market AND y.listing_id=r.listing_id WHERE s.enabled
 UNION ALL
 SELECT y.market,y.listing_id,NULL,'dataset_only','dataset',y.city,y.neighborhood,y.address,y.price,y.rooms,y.area_sqm,y.data->>'property_type',y.url,y.first_seen_at,NULL::jsonb
 FROM yad2_dataset y WHERE y.city IN ('חיפה','נתניה','פתח תקווה') AND NOT EXISTS (SELECT 1 FROM yad2_source_records r WHERE r.market=y.market AND r.listing_id=y.listing_id)
), keys AS (
 SELECT n.city_id,n.id,edge_geo_neighborhood_key_v1(n.name_he) AS k FROM neighborhoods n
 UNION SELECT n.city_id,n.id,a.normalized_alias FROM neighborhoods n JOIN neighborhood_aliases a ON a.neighborhood_id=n.id WHERE a.confidence>=0.9
), unique_keys AS (
 SELECT city_id,k,(array_agg(DISTINCT id))[1] AS neighborhood_id FROM keys WHERE k<>'' GROUP BY 1,2 HAVING count(DISTINCT id)=1
)
SELECT r.*,c.id AS city_id,k.neighborhood_id,edge_geo_address_key_v1(r.address) AS address_key,edge_geo_street_key_v1(r.address) AS street_key,
 CASE WHEN r.property_type IN ('דירה','apartment') AND r.rooms BETWEEN 1 AND 10 AND r.area_sqm BETWEEN 15 AND 500 THEN (floor(r.rooms*2)/2)::text||':'||floor(r.area_sqm/25)::text END AS cohort_key,
 CASE WHEN c.id IS NULL THEN 'city_unresolved' WHEN k.neighborhood_id IS NULL THEN 'neighborhood_unresolved' ELSE 'canonical_neighborhood_key' END AS geographic_quality
FROM raw r LEFT JOIN cities c ON (c.name_he=r.city OR lower(c.name_en)=lower(r.city)) AND c.settlement_code IN ('4000','7400','7900') AND (r.scope_cities IS NULL OR r.scope_cities ? c.name_he)
LEFT JOIN unique_keys k ON k.city_id=c.id AND k.k=edge_geo_neighborhood_key_v1(r.neighborhood);
CREATE OR REPLACE VIEW edge_shared_address_parcel_v1 AS
WITH eligible AS (
 SELECT c.id AS city_id,edge_geo_address_key_v1(p.address) AS address_key,p.gush,p.helka,e.source_url,p.reviewed_at
 FROM edge_reviewed_research_parcels p JOIN edge_research_evidence e ON e.id=p.evidence_id AND e.market=p.market AND e.listing_id=p.listing_id
 JOIN cities c ON c.name_he=p.city
 WHERE p.revoked_at IS NULL AND p.grade='official_exact' AND e.relation='address_attributes_match'
 AND e.source_kind IN ('official_planning','official_transactions') AND e.task_key IN ('address_identity','sales_comparables') AND e.source_url ~ '^https?://'
 AND e.facts->>'source_type'='official_address_parcel_record' AND e.facts->>'city'=p.city AND e.facts->>'reported_address'=p.address
 AND e.facts->>'gush'=p.gush::text AND e.facts->>'helka'=p.helka::text
)
SELECT city_id,address_key,min(gush) AS gush,min(helka) AS helka,min(source_url) AS source_url,max(reviewed_at) AS reviewed_at
FROM eligible WHERE address_key IS NOT NULL GROUP BY 1,2 HAVING count(DISTINCT (gush,helka))=1;
CREATE OR REPLACE VIEW edge_shared_listing_geo_links_v1 AS
SELECT l.market,l.listing_id,l.city_id,g.geo_level,g.geo_key,l.cohort_key
FROM edge_shared_listing_geo_v1 l LEFT JOIN edge_shared_address_parcel_v1 p ON p.city_id=l.city_id AND p.address_key=l.address_key
CROSS JOIN LATERAL (VALUES ('address',l.address_key),('street',l.street_key),('parcel',CASE WHEN p.gush IS NOT NULL THEN p.gush::text||':'||p.helka::text END),('neighborhood',COALESCE(l.neighborhood_id::text,CASE WHEN NULLIF(edge_geo_neighborhood_key_v1(l.neighborhood),'') IS NOT NULL THEN 'label:'||edge_geo_neighborhood_key_v1(l.neighborhood) END)),('city',l.city_id::text)) g(geo_level,geo_key)
WHERE l.city_id IS NOT NULL AND g.geo_key IS NOT NULL;
CREATE OR REPLACE VIEW edge_shared_geo_sales_v1 AS
WITH canon AS (
 SELECT DISTINCT ON (t.city_id,COALESCE(t.parcel_id::text,t.property_id::text,t.address_text,t.id::text),t.deal_date,t.amount_nis,t.area_sqm,t.rooms)
 t.city_id,t.neighborhood_id,edge_geo_address_key_v1(t.address_text) AS address_key,COALESCE(edge_geo_street_key_v1(t.address_text),lower(regexp_replace(trim(s.name_he),'[[:space:]]+',' ','g'))) AS street_key,
 CASE WHEN p.gush IS NOT NULL AND p.helka IS NOT NULL THEN p.gush::text||':'||p.helka::text END AS parcel_key,t.deal_date,t.amount_nis/t.area_sqm AS pp,t.rooms,t.area_sqm
 FROM comparable_transactions t JOIN cities c ON c.id=t.city_id AND c.settlement_code IN ('4000','7400','7900')
 LEFT JOIN parcels p ON p.id=t.parcel_id AND p.city_id=t.city_id LEFT JOIN streets s ON s.id=t.street_id AND s.city_id=t.city_id
 WHERE t.is_comparable AND t.ownership_fraction=1 AND t.nature='דירה בבית קומות' AND t.deal_date BETWEEN current_date-interval '18 months' AND current_date AND t.area_sqm BETWEEN 15 AND 500 AND t.rooms BETWEEN 1 AND 10 AND t.amount_nis/NULLIF(t.area_sqm,0) BETWEEN 3000 AND 100000
 ORDER BY t.city_id,COALESCE(t.parcel_id::text,t.property_id::text,t.address_text,t.id::text),t.deal_date,t.amount_nis,t.area_sqm,t.rooms,t.id
), archive AS (
 SELECT DISTINCT ON (city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms) city_id,neighborhood_id,NULL::text AS address_key,NULL::text AS street_key,gush::text||':'||helka::text AS parcel_key,deal_date,price_sqm AS pp,rooms,area_sqm
 FROM edge_archive_comparables_cache_v1 WHERE quality_state='comparison_candidate' AND deal_date BETWEEN current_date-interval '18 months' AND current_date
 ORDER BY city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,source_key
), sales AS (
 SELECT 'canonical'::text AS pool,* FROM canon UNION ALL SELECT 'archive'::text,* FROM archive
)
SELECT city_id,g.geo_level,g.geo_key,pool,b.cohort_key,count(*) AS sample_count,max(deal_date) AS latest_deal_date,
 percentile_cont(0.25) WITHIN GROUP(ORDER BY pp) AS p25_pp_sqm,percentile_cont(0.5) WITHIN GROUP(ORDER BY pp) AS median_pp_sqm,percentile_cont(0.75) WITHIN GROUP(ORDER BY pp) AS p75_pp_sqm,
 count(*) FILTER(WHERE deal_date>=current_date-90) AS recent_90d_count
FROM sales CROSS JOIN LATERAL (VALUES ('address',address_key),('street',street_key),('parcel',parcel_key),('neighborhood',neighborhood_id::text)) g(geo_level,geo_key)
CROSS JOIN LATERAL (VALUES ('all'),((floor(rooms*2)/2)::text||':'||floor(area_sqm/25)::text)) b(cohort_key)
WHERE g.geo_key IS NOT NULL GROUP BY 1,2,3,4,5;
CREATE OR REPLACE VIEW edge_shared_geo_rents_v1 AS
SELECT l.city_id,g.geo_level,g.geo_key,l.provider AS evidence_pool,b.cohort_key,
 count(*) AS asking_ad_count,max(l.retrieved_at) AS latest_retrieval,percentile_cont(0.5) WITHIN GROUP(ORDER BY l.price) AS median_asking_rent
FROM edge_shared_listing_geo_v1 l JOIN edge_shared_listing_geo_links_v1 g USING(market,listing_id,city_id)
CROSS JOIN LATERAL (VALUES ('all'),(l.cohort_key)) b(cohort_key)
WHERE l.market='rent' AND l.cohort_key IS NOT NULL AND l.price BETWEEN 500 AND 30000 AND l.source_state NOT IN ('error','filtered') AND g.geo_level<>'city'
GROUP BY 1,2,3,4,5;
CREATE OR REPLACE VIEW edge_shared_geo_renewal_v1 AS
WITH matches AS (
 SELECT p.city_id,'neighborhood'::text AS geo_level,p.neighborhood_id::text AS geo_key,p.id AS project_id,'neighborhood_context_only'::text AS relation,p.source_url AS evidence_url FROM renewal_projects p WHERE p.neighborhood_id IS NOT NULL
 UNION ALL
 SELECT p.city_id,'address',edge_geo_address_key_v1(trim(a.street_name)||' '||trim(a.house_number)),p.id,CASE WHEN a.membership='verified' AND a.source_url ~ '^https?://' THEN 'record_verified_address' ELSE 'address_unverified' END,a.source_url FROM renewal_projects p JOIN renewal_project_addresses a ON a.project_id=p.id
 UNION ALL
 SELECT p.city_id,'street',edge_geo_street_key_v1(trim(a.street_name)||' '||trim(a.house_number)),p.id,'street_context_only',a.source_url FROM renewal_projects p JOIN renewal_project_addresses a ON a.project_id=p.id
)
SELECT m.city_id,m.geo_level,m.geo_key,count(DISTINCT m.project_id) AS project_count,count(DISTINCT m.project_id) FILTER(WHERE m.relation='record_verified_address') AS verified_address_project_count,
 jsonb_agg(DISTINCT jsonb_build_object('project_id',p.id,'name',p.project_name,'stage',p.stage,'status',p.status,'plan',p.plan_number,'relation',m.relation,'source_url',m.evidence_url)) AS project_context
FROM matches m JOIN renewal_projects p ON p.id=m.project_id WHERE m.geo_key IS NOT NULL GROUP BY 1,2,3;

CREATE TABLE IF NOT EXISTS edge_shared_geo_evidence (
 id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, city_id uuid NOT NULL REFERENCES cities(id), geo_level text NOT NULL CHECK(geo_level IN ('city','neighborhood','street','address','parcel')), geo_key text NOT NULL CHECK(length(trim(geo_key))>0),
 task_key text NOT NULL CHECK(task_key IN ('address_identity','sales_comparables','rent_context','renewal','demographics','transport','infrastructure')),
 source_url text NOT NULL CHECK(source_url ~ '^https?://'), source_kind text NOT NULL, source_date date, retrieved_at timestamptz NOT NULL DEFAULT now(),
 facts jsonb NOT NULL CHECK(jsonb_typeof(facts)='object'), limitation text NOT NULL, UNIQUE(city_id,geo_level,geo_key,task_key,source_url,facts)
);
CREATE OR REPLACE VIEW edge_shared_listing_enrichment_v1 AS
WITH l AS MATERIALIZED (SELECT * FROM edge_shared_listing_geo_v1),
 k AS MATERIALIZED (SELECT * FROM edge_shared_listing_geo_links_v1),
 sales AS MATERIALIZED (SELECT * FROM edge_shared_geo_sales_v1),
 rents AS MATERIALIZED (SELECT * FROM edge_shared_geo_rents_v1),
 renewal AS MATERIALIZED (SELECT * FROM edge_shared_geo_renewal_v1),
 sold AS (
 SELECT k.market,k.listing_id,s.*,row_number() OVER(PARTITION BY k.market,k.listing_id ORDER BY
 (s.cohort_key=k.cohort_key AND s.sample_count>=5) DESC NULLS LAST,(s.sample_count>=5) DESC,(s.recent_90d_count>=5) DESC,
 CASE s.geo_level WHEN 'address' THEN 1 WHEN 'parcel' THEN 2 WHEN 'street' THEN 3 ELSE 4 END,
 s.sample_count DESC,s.latest_deal_date DESC,s.pool) AS rn
 FROM k JOIN sales s USING(city_id,geo_level,geo_key) WHERE k.market='sale' AND (s.cohort_key='all' OR s.cohort_key=k.cohort_key)
), rental AS (
 SELECT k.market,k.listing_id,r.*,row_number() OVER(PARTITION BY k.market,k.listing_id ORDER BY
 (r.cohort_key=k.cohort_key AND r.asking_ad_count>=5) DESC NULLS LAST,(r.asking_ad_count>=5) DESC, CASE r.geo_level WHEN 'address' THEN 1 WHEN 'parcel' THEN 2 WHEN 'street' THEN 3 ELSE 4 END,
 r.asking_ad_count DESC,r.latest_retrieval DESC,r.evidence_pool) AS rn
 FROM k JOIN rents r USING(city_id,geo_level,geo_key) WHERE k.market='sale' AND (r.cohort_key='all' OR r.cohort_key=k.cohort_key)
), projects AS (
 SELECT k.market,k.listing_id,sum(r.verified_address_project_count) FILTER(WHERE k.geo_level='address') AS exact_address_project_count,
 jsonb_object_agg(k.geo_level,r.project_context) AS renewal_context
 FROM k JOIN renewal r USING(city_id,geo_level,geo_key) GROUP BY 1,2
), evidence AS (
 SELECT k.market,k.listing_id,count(DISTINCT e.id) AS shared_fact_count, count(DISTINCT e.id) FILTER(WHERE e.source_date IS NOT NULL) AS dated_shared_fact_count
 FROM k JOIN edge_shared_geo_evidence e USING(city_id,geo_level,geo_key) GROUP BY 1,2
), transport AS (
 SELECT neighborhood_id,count(*) AS project_count,jsonb_agg(jsonb_build_object('id',id,'name',name,'category',category,'status',status,'expected_completion',expected_completion,'source_url',source_url)) AS projects
 FROM infrastructure_projects WHERE neighborhood_id IS NOT NULL AND source_url ~ '^https?://' GROUP BY 1
), demog AS (
 SELECT DISTINCT ON (neighborhood_id) neighborhood_id,observation_year,population,population_growth_from_2022_pct,profile_quality,safe_for_score,median_annual_employee_wage,employment_pct
 FROM neighborhood_cbs_profiles ORDER BY neighborhood_id,observation_year DESC,calculated_at DESC
)
SELECT l.market,l.listing_id,l.scope_id,l.city,l.neighborhood,l.address,l.price,l.rooms,l.area_sqm,l.property_type,l.source_state,l.provider,l.source_url,l.city_id,l.neighborhood_id,l.address_key,l.street_key,l.geographic_quality,l.cohort_key,
 s.geo_level AS sales_context_level,s.pool AS sales_pool,s.cohort_key AS sales_cohort,s.sample_count AS sales_sample_count,s.latest_deal_date,s.recent_90d_count,s.median_pp_sqm,s.p25_pp_sqm,s.p75_pp_sqm,
 CASE WHEN l.cohort_key=s.cohort_key AND s.sample_count>=5 AND l.price>0 AND l.area_sqm>0 THEN round((100*(1-l.price/(l.area_sqm*s.median_pp_sqm)))::numeric,2) END AS indicative_historical_gap_pct,
 r.geo_level AS rent_context_level,r.evidence_pool AS rent_evidence_pool,r.cohort_key AS rent_cohort,r.asking_ad_count,r.latest_retrieval,
 CASE WHEN l.cohort_key=r.cohort_key AND r.asking_ad_count>=5 THEN r.median_asking_rent END AS indicative_observed_asking_rent,
 COALESCE(j.exact_address_project_count,0) AS exact_address_project_count,j.renewal_context,
 d.observation_year AS demographic_year,d.population,d.population_growth_from_2022_pct,d.profile_quality AS demographic_quality,COALESCE(d.safe_for_score,false) AS demographic_score_ready,
 COALESCE(e.shared_fact_count,0) AS shared_fact_count,COALESCE(e.dated_shared_fact_count,0) AS dated_shared_fact_count,
 ARRAY_REMOVE(ARRAY[CASE WHEN l.city_id IS NULL THEN 'city_identity' END,CASE WHEN l.address_key IS NULL THEN 'numbered_address' END,
 CASE WHEN l.neighborhood_id IS NULL THEN 'canonical_neighborhood' END,CASE WHEN l.market='sale' AND l.cohort_key IS NULL THEN 'comparable_property_attributes' END,
 CASE WHEN l.market='sale' AND (s.cohort_key IS DISTINCT FROM l.cohort_key OR COALESCE(s.recent_90d_count,0)<5) THEN 'fresh_matched_closed_sales' END,
 CASE WHEN l.market='sale' AND (r.cohort_key IS DISTINCT FROM l.cohort_key OR COALESCE(r.asking_ad_count,0)<5) THEN 'matched_asking_rent' END,
 CASE WHEN l.market='sale' AND COALESCE(j.exact_address_project_count,0)=0 THEN 'renewal_address_check' END,
 CASE WHEN NOT COALESCE(d.safe_for_score,false) THEN 'demographic_mapping_or_quality' END,CASE WHEN tr.project_count IS NULL THEN 'transport_infrastructure_mapping' END],NULL) AS missing_layers,
 'shared_context_only_not_verified_availability_or_valuation'::text AS decision_state,
 CASE WHEN r.asking_ad_count>=5 AND r.cohort_key='all' THEN r.median_asking_rent END AS broad_asking_rent_context,
 CASE WHEN l.neighborhood_id IS NULL AND NULLIF(edge_geo_neighborhood_key_v1(l.neighborhood),'') IS NOT NULL THEN 'label:'||edge_geo_neighborhood_key_v1(l.neighborhood) END AS unmapped_source_neighborhood_key,
 COALESCE(tr.project_count,0) AS mapped_infrastructure_count,tr.projects AS infrastructure_context,d.employment_pct,d.median_annual_employee_wage
FROM l LEFT JOIN sold s ON s.market=l.market AND s.listing_id=l.listing_id AND s.rn=1
LEFT JOIN rental r ON r.market=l.market AND r.listing_id=l.listing_id AND r.rn=1
LEFT JOIN projects j ON j.market=l.market AND j.listing_id=l.listing_id
LEFT JOIN evidence e ON e.market=l.market AND e.listing_id=l.listing_id
LEFT JOIN demog d ON d.neighborhood_id=l.neighborhood_id LEFT JOIN transport tr ON tr.neighborhood_id=l.neighborhood_id;
CREATE OR REPLACE VIEW edge_shared_geo_research_queue_v1 AS
WITH l AS MATERIALIZED (SELECT * FROM edge_shared_listing_enrichment_v1), needs AS (
 SELECT city_id,city,'neighborhood'::text AS geo_level,neighborhood_id::text AS geo_key,neighborhood AS geo_label,task AS task_key,market,listing_id
 FROM l CROSS JOIN LATERAL unnest(missing_layers) task
 WHERE neighborhood_id IS NOT NULL AND task IN ('fresh_matched_closed_sales','matched_asking_rent','demographic_mapping_or_quality','transport_infrastructure_mapping')
 UNION ALL
 SELECT city_id,city,'neighborhood',unmapped_source_neighborhood_key,neighborhood,'canonical_neighborhood_mapping',market,listing_id FROM l WHERE city_id IS NOT NULL AND unmapped_source_neighborhood_key IS NOT NULL
 UNION ALL
 SELECT city_id,city,'address',address_key,address,task,market,listing_id
 FROM l CROSS JOIN LATERAL unnest(missing_layers) task WHERE city_id IS NOT NULL AND address_key IS NOT NULL AND task='renewal_address_check'
 UNION ALL
 SELECT city_id,city,'address',address_key,address,'address_parcel_identity',market,listing_id FROM l
 WHERE market='sale' AND city_id IS NOT NULL AND address_key IS NOT NULL AND NOT EXISTS (SELECT 1 FROM edge_shared_address_parcel_v1 p WHERE p.city_id=l.city_id AND p.address_key=l.address_key)
), groups AS (
 SELECT city_id,(SELECT name_he FROM cities WHERE id=needs.city_id) AS city,geo_level,geo_key,min(geo_label) AS geo_label,task_key,count(DISTINCT (market,listing_id)) AS impacted_listing_count,
 count(DISTINCT listing_id) FILTER(WHERE market='sale') AS impacted_sale_count
 FROM needs GROUP BY city_id,geo_level,geo_key,task_key
)
SELECT g.*,e.latest_evidence_at,e.shared_evidence_count,CASE WHEN e.latest_evidence_at>=now()-interval '7 days' THEN 'recent_evidence_review' ELSE 'research_pending' END AS work_state
FROM groups g LEFT JOIN LATERAL (SELECT max(retrieved_at) latest_evidence_at,count(*) shared_evidence_count FROM edge_shared_geo_evidence e WHERE e.city_id=g.city_id AND e.geo_level=g.geo_level AND e.geo_key=g.geo_key AND e.task_key=CASE g.task_key WHEN 'fresh_matched_closed_sales' THEN 'sales_comparables' WHEN 'matched_asking_rent' THEN 'rent_context' WHEN 'renewal_address_check' THEN 'renewal' WHEN 'address_parcel_identity' THEN 'address_identity' WHEN 'transport_infrastructure_mapping' THEN 'transport' ELSE 'demographics' END) e ON true;

CREATE OR REPLACE FUNCTION edge_import_shared_geo_evidence_v1() RETURNS bigint LANGUAGE sql AS $$
 WITH candidate AS (
  SELECT DISTINCT l.city_id,'neighborhood'::text AS geo_level,l.neighborhood_id::text AS geo_key,
  CASE e.task_key WHEN 'sales_comparables' THEN 'sales_comparables' ELSE 'rent_context' END AS task_key,
  e.source_url,e.source_kind,e.source_date,e.retrieved_at,e.facts,
  'Existing neighborhood-level research evidence, reused only as area context; not subject valuation or availability.'::text AS limitation
  FROM edge_research_evidence e JOIN edge_shared_listing_geo_v1 l USING(market,listing_id)
  WHERE l.city_id IS NOT NULL AND l.neighborhood_id IS NOT NULL AND e.relation='neighborhood_context'
  AND e.facts->>'city'=l.city AND edge_geo_neighborhood_key_v1(e.facts->>'neighborhood')=edge_geo_neighborhood_key_v1(l.neighborhood)
  AND e.task_key IN ('sales_comparables','rent_evidence')
  AND e.facts->>'source_type' IN ('reported_neighborhood_sales','market_asking_summary','indexed_neighborhood_asking_rent')
  AND e.source_url ~ '^https?://'
  UNION
  SELECT DISTINCT l.city_id,'address',l.address_key,CASE WHEN e.task_key='renewal_membership' THEN 'renewal' ELSE 'address_identity' END,
  e.source_url,e.source_kind,e.source_date,e.retrieved_at,e.facts,
  'Existing explicit address-level official source; still context only, not automatic plan membership or parcel approval.'
  FROM edge_research_evidence e JOIN edge_shared_listing_geo_v1 l USING(market,listing_id)
  WHERE l.city_id IS NOT NULL AND l.address_key IS NOT NULL AND e.relation='address_attributes_match'
  AND e.facts->>'city'=l.city AND edge_geo_address_key_v1(e.facts->>'reported_address')=l.address_key
  AND e.source_kind IN ('official_planning','official_transactions') AND e.task_key IN ('renewal_membership','address_identity','sales_comparables')
  AND e.facts->>'source_type' IN ('municipal_address_list','official_address_parcel_record') AND e.source_url ~ '^https?://'
 ), written AS (
 INSERT INTO edge_shared_geo_evidence(city_id,geo_level,geo_key,task_key,source_url,source_kind,source_date,retrieved_at,facts,limitation)
 SELECT city_id,geo_level,geo_key,task_key,source_url,source_kind,source_date,retrieved_at,facts,limitation FROM candidate
 WHERE octet_length(facts::text)<1800 ON CONFLICT DO NOTHING RETURNING id
 ) SELECT count(*) FROM written
$$;
CREATE TABLE IF NOT EXISTS edge_shared_geo_attempts (
 id bigint GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, city_id uuid NOT NULL REFERENCES cities(id), geo_level text NOT NULL, geo_key text NOT NULL, task_key text NOT NULL,
 outcome text NOT NULL CHECK(outcome IN ('evidence_saved','no_new_evidence','source_blocked','manual_required')), attempted_at timestamptz NOT NULL DEFAULT now(), note text NOT NULL
);
CREATE INDEX IF NOT EXISTS edge_shared_geo_attempts_lookup ON edge_shared_geo_attempts(city_id,geo_level,geo_key,task_key,attempted_at DESC);

CREATE OR REPLACE VIEW edge_shared_geo_dispatch_v1 AS
SELECT q.*,a.attempted_at AS last_attempt_at,a.outcome AS last_outcome,
 (a.attempted_at IS NULL OR a.attempted_at<now()-CASE WHEN a.outcome='source_blocked' THEN interval '7 days' WHEN a.outcome='manual_required' THEN interval '14 days' ELSE interval '3 days' END) AS eligible,
 row_number() OVER(PARTITION BY q.city_id ORDER BY CASE WHEN q.geo_level='neighborhood' THEN 0 ELSE 1 END, q.impacted_sale_count DESC,q.impacted_listing_count DESC,a.attempted_at NULLS FIRST,q.geo_key,q.task_key) AS research_priority
FROM edge_shared_geo_research_queue_v1 q LEFT JOIN LATERAL
 (SELECT attempted_at,outcome FROM edge_shared_geo_attempts a WHERE a.city_id=q.city_id AND a.geo_level=q.geo_level AND a.geo_key=q.geo_key AND a.task_key=q.task_key ORDER BY attempted_at DESC,id DESC LIMIT 1) a ON true;