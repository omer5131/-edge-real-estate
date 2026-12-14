CREATE OR REPLACE VIEW edge_research_sales_v1 AS
WITH canonical AS (
 SELECT DISTINCT ON(neighborhood_id,coalesce(parcel_id::text,property_id::text,nullif(trim(address_text),''),id::text),deal_date,amount_nis,area_sqm,rooms)
 neighborhood_id,'canonical'::text comparison_pool,id::text reference,source_id,deal_date,amount_nis,area_sqm,rooms,amount_nis/nullif(area_sqm,0) price_sqm,address_text address
 FROM comparable_transactions WHERE is_comparable AND nature='דירה בבית קומות' AND ownership_fraction=1 AND neighborhood_id IS NOT NULL
 AND deal_date BETWEEN current_date-interval '60 months' AND current_date AND area_sqm BETWEEN 15 AND 500 AND rooms BETWEEN 1 AND 10 AND amount_nis/nullif(area_sqm,0) BETWEEN 3000 AND 100000
 ORDER BY neighborhood_id,coalesce(parcel_id::text,property_id::text,nullif(trim(address_text),''),id::text),deal_date,amount_nis,area_sqm,rooms,id
), archive AS (
 SELECT DISTINCT ON(city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms)
 neighborhood_id,'archive'::text comparison_pool,source_key reference,'over_tax_archive'::text source_id,deal_date,amount_nis,area_sqm,rooms,price_sqm,NULL::text address
 FROM edge_archive_transaction_candidates_v1 WHERE quality_state='comparison_candidate' AND deal_date BETWEEN current_date-interval '60 months' AND current_date
 ORDER BY city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,source_key
), all_pools AS MATERIALIZED (SELECT * FROM canonical UNION ALL SELECT * FROM archive), sizes AS (
 SELECT neighborhood_id,comparison_pool,count(*) FILTER(WHERE deal_date>=current_date-interval '12 months') n12,max(deal_date) latest,count(*) n60
 FROM all_pools GROUP BY 1,2
), choice AS (
 SELECT DISTINCT ON(neighborhood_id) neighborhood_id,comparison_pool FROM sizes ORDER BY neighborhood_id,(n12>=5) DESC,n12 DESC,latest DESC,n60 DESC,comparison_pool
)
SELECT a.* FROM all_pools a JOIN choice c USING(neighborhood_id,comparison_pool);

CREATE OR REPLACE VIEW edge_research_area_metrics_v1 AS
WITH s AS (
 SELECT neighborhood_id,comparison_pool,max(deal_date) latest_deal_date,
 count(*) FILTER(WHERE deal_date>=current_date-interval '3 months')::int n3,
 count(*) FILTER(WHERE deal_date>=current_date-interval '12 months')::int n12,
 count(*) FILTER(WHERE deal_date>=current_date-interval '36 months')::int n36,
 count(*)::int n60,
 count(*) FILTER(WHERE deal_date>=current_date-interval '24 months' AND deal_date<current_date-interval '12 months')::int prior_n12,
 count(*) FILTER(WHERE deal_date>=current_date-interval '48 months' AND deal_date<current_date-interval '36 months')::int prior_n36,
 percentile_cont(.5) WITHIN GROUP(ORDER BY price_sqm) FILTER(WHERE deal_date>=current_date-interval '12 months') median12,
 percentile_cont(.25) WITHIN GROUP(ORDER BY price_sqm) FILTER(WHERE deal_date>=current_date-interval '12 months') p25,
 percentile_cont(.75) WITHIN GROUP(ORDER BY price_sqm) FILTER(WHERE deal_date>=current_date-interval '12 months') p75,
 percentile_cont(.5) WITHIN GROUP(ORDER BY amount_nis) FILTER(WHERE deal_date>=current_date-interval '12 months') median_amount,
 percentile_cont(.5) WITHIN GROUP(ORDER BY price_sqm) FILTER(WHERE deal_date>=current_date-interval '24 months' AND deal_date<current_date-interval '12 months') prior12,
 percentile_cont(.5) WITHIN GROUP(ORDER BY price_sqm) FILTER(WHERE deal_date>=current_date-interval '48 months' AND deal_date<current_date-interval '36 months') prior36
 FROM edge_research_sales_v1 GROUP BY 1,2
)
SELECT n.id neighborhood_id,s.comparison_pool,s.latest_deal_date,coalesce(s.n3,0) transaction_count_3m,coalesce(s.n12,0) transaction_count_12m,
 coalesce(s.n36,0) transaction_count_36m,coalesce(s.n60,0) transaction_count_60m,
 CASE WHEN s.n12>=5 THEN round(s.median12::numeric,0)::float8 END median_price_sqm_12m,
 CASE WHEN s.n12>=5 THEN round(s.p25::numeric,0)::float8 END p25_price_sqm_12m,
 CASE WHEN s.n12>=5 THEN round(s.p75::numeric,0)::float8 END p75_price_sqm_12m,
 CASE WHEN s.n12>=5 THEN round(s.median_amount::numeric,0)::float8 END median_deal_amount_12m,
 CASE WHEN s.n12>=5 AND s.prior_n12>=5 THEN round((100*(s.median12/nullif(s.prior12,0)-1))::numeric,2)::float8 END price_change_1y,
 CASE WHEN s.n12>=5 AND s.prior_n36>=5 THEN round((100*(s.median12/nullif(s.prior36,0)-1))::numeric,2)::float8 END price_change_3y,
 CASE WHEN coalesce(s.n12,0)<5 THEN 'insufficient' WHEN s.latest_deal_date<current_date-90 THEN 'stale' ELSE 'historical_sample' END data_quality,
 CASE WHEN coalesce(s.n12,0)<5 THEN 'insufficient' WHEN s.n12>=20 THEN 'high' WHEN s.n12>=10 THEN 'medium' ELSE 'low' END sample_confidence,
 'one_source_per_neighborhood_no_cross_source_sum'::text coverage_method
FROM neighborhoods n LEFT JOIN s ON s.neighborhood_id=n.id;

CREATE OR REPLACE VIEW edge_research_area_inventory_v1 AS
SELECT n.id neighborhood_id,
 count(s.listing_id) FILTER(WHERE s.market='sale' AND s.inventory_state='discovery')::int sale_discovered,
 count(s.listing_id) FILTER(WHERE s.market='rent' AND s.inventory_state='discovery')::int rent_discovered,
 count(s.listing_id) FILTER(WHERE s.market='sale' AND s.verified_live)::int sale_verified,
 count(s.listing_id) FILTER(WHERE s.market='rent' AND s.verified_live)::int rent_verified,
 CASE WHEN count(s.price) FILTER(WHERE s.market='rent' AND s.inventory_state='discovery' AND s.price>0 AND s.property_fields->>'property_type' IN ('דירה','apartment'))>=5
 THEN percentile_cont(.5) WITHIN GROUP(ORDER BY s.price) FILTER(WHERE s.market='rent' AND s.inventory_state='discovery' AND s.price>0 AND s.property_fields->>'property_type' IN ('דירה','apartment')) END indicative_discovered_rent,
 count(s.price) FILTER(WHERE s.market='rent' AND s.inventory_state='discovery' AND s.price>0 AND s.property_fields->>'property_type' IN ('דירה','apartment'))::int indicative_rent_sample,
 max(s.collected_at) FILTER(WHERE s.market='rent' AND s.inventory_state='discovery') latest_rent_retrieval
FROM neighborhoods n LEFT JOIN edge_listing_screening_v1 s ON s.neighborhood_id=n.id GROUP BY n.id;
