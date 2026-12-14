CREATE OR REPLACE VIEW edge_listing_screening_v1 AS
WITH discovery AS (
 SELECT d.market,d.listing_id,d.city,d.neighborhood,d.address,d.price,d.rooms,d.area_sqm,d.floor,d.url,d.source_url_kind,d.acquisition_url,d.collected_at,
 NULL::timestamptz source_observed_at,NULL::text published_at,false verified_live,'discovery'::text inventory_state,r.payload
 FROM edge_yad2_discovery_references_v1 d JOIN yad2_source_records r USING(market,listing_id)
 WHERE d.state='awaiting_detail' AND d.scope_id IN (SELECT id FROM yad2_crawl_scopes WHERE enabled AND id IN ('recent-haifa-sale','recent-haifa-rent','recent-netanya-sale','recent-netanya-rent','recent-petah-tikva-sale','recent-petah-tikva-rent')) AND NOT EXISTS(SELECT 1 FROM yad2_dataset y WHERE y.market=d.market AND y.listing_id=d.listing_id)
), processed AS (
 SELECT y.market,y.listing_id,y.city,y.neighborhood,y.address,y.price,y.rooms,y.area_sqm,y.floor,y.url,
 CASE WHEN y.url ~ '^https://(www\.)?yad2\.co\.il/realestate/item/([a-zA-Z0-9_-]+/)?[a-zA-Z0-9_-]+/?(\?.*)?$' AND regexp_replace(split_part(y.url,'?',1),'^.*/([^/]+)/?$','\1')=y.listing_id THEN 'item' ELSE 'search' END source_url_kind,
 NULL::text acquisition_url,y.first_seen_at collected_at,v.source_observed_at,y.published_at,
 (y.status='active' AND v.source_observed_at>=now()-interval '7 days' AND y.last_seen_at=v.source_observed_at) IS TRUE verified_live,
 'processed'::text inventory_state,y.data payload
 FROM yad2_dataset y LEFT JOIN LATERAL(SELECT max(o.source_observed_at) source_observed_at FROM edge_yad2_observations o WHERE o.market=y.market AND o.listing_id=y.listing_id AND o.observation_kind='live_detail' AND o.evidence->>'identity_verified'='true' AND o.evidence->>'active_verified'='true' AND nullif(trim(o.evidence->>'license_reference'),'') IS NOT NULL AND o.source_observed_at<=now())v ON true
 WHERE y.status='active' AND y.city IN ('חיפה','נתניה','פתח תקווה')
), legacy AS (
 SELECT 'sale'::text market,l.source_listing_id listing_id,c.name_he city,n.name_he neighborhood,l.canonical_address address,s.asking_price_nis price,s.rooms,s.area_sqm,s.floor::text,l.url,'search'::text source_url_kind,l.url acquisition_url,l.first_seen_at collected_at,
 NULL::timestamptz source_observed_at,NULL::text published_at,false verified_live,'legacy'::text inventory_state,s.payload
 FROM listings l JOIN cities c ON c.id=l.city_id LEFT JOIN neighborhoods n ON n.id=l.neighborhood_id
 LEFT JOIN LATERAL(SELECT * FROM listing_snapshots WHERE listing_id=l.id ORDER BY observed_at DESC LIMIT 1)s ON true
 WHERE l.source_id='yad2_sale' AND l.status='active' AND c.settlement_code IN ('4000','7400','7900')
 AND NOT EXISTS(SELECT 1 FROM yad2_dataset y WHERE y.market='sale' AND y.listing_id=l.source_listing_id)
 AND NOT EXISTS(SELECT 1 FROM yad2_source_records r WHERE r.market='sale' AND r.listing_id=l.source_listing_id)
), ads AS MATERIALIZED (
 SELECT * FROM discovery UNION ALL SELECT * FROM processed UNION ALL SELECT * FROM legacy
), keys AS (
 SELECT n.city_id,n.id,lower(regexp_replace(replace(replace(n.name_he,'״',''),'"',''),'[[:space:][:punct:]]','','g')) key FROM neighborhoods n
 UNION SELECT n.city_id,n.id,a.normalized_alias FROM neighborhood_aliases a JOIN neighborhoods n ON n.id=a.neighborhood_id WHERE a.confidence>=.9
), unique_keys AS (
 SELECT city_id,key,(array_agg(DISTINCT id))[1] id FROM keys WHERE key<>'' GROUP BY 1,2 HAVING count(DISTINCT id)=1
), mapped AS MATERIALIZED (
 SELECT a.*,c.id city_id,k.id neighborhood_id,
 (SELECT count(*)::int FROM renewal_project_addresses r JOIN renewal_projects p ON p.id=r.project_id
 WHERE r.membership='verified' AND p.city_id=c.id AND r.source_url ~ '^https?://' AND regexp_replace(trim(a.address),'\s+',' ','g')=trim(r.street_name)||' '||trim(r.house_number)) renewal_matches,
 (SELECT min(r.source_url) FROM renewal_project_addresses r JOIN renewal_projects p ON p.id=r.project_id
 WHERE r.membership='verified' AND p.city_id=c.id AND r.source_url ~ '^https?://' AND regexp_replace(trim(a.address),'\s+',' ','g')=trim(r.street_name)||' '||trim(r.house_number)) renewal_source
 FROM ads a LEFT JOIN cities c ON c.name_he=a.city AND c.settlement_code IN ('4000','7400','7900')
 LEFT JOIN unique_keys k ON k.city_id=c.id AND k.key=lower(regexp_replace(replace(replace(a.neighborhood,'״',''),'"',''),'[[:space:][:punct:]]','','g'))
), canonical_comps AS MATERIALIZED (
 SELECT DISTINCT ON(neighborhood_id,coalesce(parcel_id::text,property_id::text,trim(address_text),id::text),deal_date,amount_nis,area_sqm,rooms)
 'canonical'::text pool, id::text reference,source_id,neighborhood_id,deal_date,amount_nis,area_sqm,rooms,amount_nis/nullif(area_sqm,0) pp_sqm,address_text address
 FROM comparable_transactions WHERE is_comparable AND ownership_fraction=1 AND nature='דירה בבית קומות' AND neighborhood_id IS NOT NULL AND deal_date BETWEEN current_date-interval '18 months' AND current_date
 AND area_sqm BETWEEN 15 AND 500 AND rooms BETWEEN 1 AND 10 AND amount_nis/nullif(area_sqm,0) BETWEEN 3000 AND 100000
 ORDER BY neighborhood_id,coalesce(parcel_id::text,property_id::text,trim(address_text),id::text),deal_date,amount_nis,area_sqm,rooms,id
), archive_comps AS MATERIALIZED (
 SELECT DISTINCT ON(city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms)
 'archive'::text pool,source_key reference,'over_tax_archive'::text source_id,neighborhood_id,deal_date,amount_nis,area_sqm,rooms,price_sqm pp_sqm,NULL::text address
 FROM edge_archive_transaction_candidates_v1 WHERE quality_state='comparison_candidate' AND deal_date BETWEEN current_date-interval '18 months' AND current_date
 ORDER BY city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,source_key
), matched AS (
 SELECT a.market,a.listing_id,c.*,row_number() OVER(PARTITION BY a.market,a.listing_id,c.pool ORDER BY abs(c.area_sqm-a.area_sqm)/a.area_sqm+abs(c.rooms-a.rooms)/2, c.deal_date DESC,c.reference) rn
 FROM mapped a JOIN (SELECT * FROM canonical_comps UNION ALL SELECT * FROM archive_comps)c ON c.neighborhood_id=a.neighborhood_id
 AND c.area_sqm BETWEEN a.area_sqm*.8 AND a.area_sqm*1.2 AND abs(c.rooms-a.rooms)<=.5
 WHERE a.area_sqm BETWEEN 15 AND 500 AND a.rooms BETWEEN 1 AND 10 AND a.payload->>'property_type' IN ('דירה','apartment')
), samples AS (
 SELECT market,listing_id,pool,count(*)::int comp_count,max(deal_date) latest_comp_date,
 percentile_cont(.5) WITHIN GROUP(ORDER BY pp_sqm)::numeric median_pp_sqm,
 jsonb_agg(jsonb_build_object('reference',reference,'source_id',source_id,'date',deal_date,'price',amount_nis,'sqm',area_sqm,'rooms',rooms,'price_sqm',round(pp_sqm),'address',address) ORDER BY rn) FILTER(WHERE rn<=5) comparable_examples
 FROM matched GROUP BY 1,2,3
), chosen AS (
 SELECT DISTINCT ON(market,listing_id) * FROM samples
 ORDER BY market,listing_id,(comp_count>=5 AND latest_comp_date>=current_date-180) DESC,comp_count DESC,latest_comp_date DESC,pool
), metrics AS (
 SELECT a.*,coalesce(s.comp_count,0) comp_count,s.pool comparison_pool,s.latest_comp_date,s.median_pp_sqm,s.comparable_examples,
 CASE WHEN s.comp_count>=5 AND s.latest_comp_date>=current_date-180 THEN round(a.area_sqm*s.median_pp_sqm) END indicative_value,
 CASE WHEN a.market='sale' AND a.price>0 AND s.comp_count>=5 AND s.latest_comp_date>=current_date-180 THEN round(100*(1-a.price/nullif(a.area_sqm*s.median_pp_sqm,0)),1) END discount_pct,
 CASE WHEN a.market='rent' AND a.price>0 AND s.comp_count>=5 AND s.latest_comp_date>=current_date-180 THEN round(1200*a.price/nullif(a.area_sqm*s.median_pp_sqm,0),2) END illustrative_gross_yield_pct,
 ((a.price>0)::int+ (a.area_sqm>0)::int + (a.rooms>0)::int + (nullif(trim(a.address),'') IS NOT NULL)::int + (a.neighborhood_id IS NOT NULL)::int + (a.source_url_kind='item')::int) completeness_unsafe
 FROM mapped a LEFT JOIN chosen s USING(market,listing_id)
), scored AS (
 SELECT m.*,
 CASE WHEN market='sale' AND discount_pct IS NOT NULL AND source_url_kind='item' AND nullif(trim(address),'') IS NOT NULL AND price BETWEEN 100000 AND 50000000
 THEN greatest(0,least(50,round((discount_pct+5)*2)))::int END price_points,
 least(20,comp_count*2) sample_points,
 round(15*((price>0) IS TRUE)::int/6.0+15*((area_sqm>0) IS TRUE)::int/6.0+15*((rooms>0) IS TRUE)::int/6.0+15*(nullif(trim(address),'') IS NOT NULL)::int/6.0+15*(neighborhood_id IS NOT NULL)::int/6.0+15*(source_url_kind='item')::int/6.0)::int completeness_points,
 CASE WHEN verified_live THEN 10 ELSE 0 END verification_points,
 CASE WHEN renewal_matches>0 THEN 5 ELSE 0 END renewal_points
 FROM metrics m
)
SELECT market,listing_id,city,neighborhood,address,price,rooms,area_sqm,floor,url,source_url_kind,acquisition_url,collected_at,source_observed_at,published_at,verified_live,inventory_state,neighborhood_id,
 CASE WHEN area_sqm>0 THEN round(price/area_sqm) END asking_price_sqm,comp_count,comparison_pool,latest_comp_date,round(median_pp_sqm) median_pp_sqm,indicative_value,discount_pct,illustrative_gross_yield_pct,comparable_examples,renewal_matches,renewal_source,
 CASE WHEN price_points IS NOT NULL THEN price_points+sample_points+completeness_points+verification_points+renewal_points END initial_score,
 jsonb_build_object('price_gap',price_points,'matched_sample',sample_points,'core_completeness',completeness_points,'verified_activity',verification_points,'address_renewal_evidence',renewal_points) score_breakdown,
 CASE WHEN market='rent' THEN 'rental_context_only'
 WHEN price_points IS NULL THEN 'insufficient_evidence'
 WHEN discount_pct>=12 AND price_points+sample_points+completeness_points+verification_points+renewal_points>=55 THEN CASE WHEN verified_live THEN 'review_priority_verified' ELSE 'review_priority_unverified' END
 ELSE 'watch_or_pass' END screening_decision,
 ARRAY_REMOVE(ARRAY[CASE WHEN NOT verified_live THEN 'activity_unverified' END,CASE WHEN source_url_kind<>'item' THEN 'direct_source_missing' END,CASE WHEN coalesce(payload->>'property_type','') NOT IN ('דירה','apartment') THEN 'property_type_unmatched' END,CASE WHEN city_id IS NULL THEN 'city_unverified' END,CASE WHEN neighborhood_id IS NULL THEN 'neighborhood_unmapped' END,CASE WHEN comp_count<5 THEN 'insufficient_matched_sales' END,CASE WHEN latest_comp_date<current_date-90 THEN 'sales_data_older_than_90d' END,CASE WHEN nullif(trim(address),'') IS NULL THEN 'address_missing' END,CASE WHEN market='rent' THEN 'not_purchase_score' END,CASE WHEN published_at IS NULL THEN 'original_publication_unknown' END],NULL) quality_flags,
 jsonb_strip_nulls(jsonb_build_object('property_type',payload->'property_type','seller_type',payload->'seller_type','condition',payload->'condition','building_floors',payload->'building_floors','entry_date',payload->'entry_date','built_area_sqm',payload->'built_area_sqm','garden_area_sqm',payload->'garden_area_sqm','amenities',payload->'amenities','features',payload->'features','description',payload->'description','latitude',payload->'latitude','longitude',payload->'longitude','location_accuracy',payload->'location_accuracy','location_source',payload->'location_source')) property_fields,
 'edge-screen-v1.0'::text model_version,now() evaluated_at
FROM scored;
