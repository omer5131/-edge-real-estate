CREATE OR REPLACE VIEW edge_deal_signals_v1 AS
WITH latest AS (
 SELECT DISTINCT ON (listing_id) listing_id, asking_price_nis, area_sqm, rooms, floor, observed_at
 FROM listing_snapshots ORDER BY listing_id, observed_at DESC, id DESC
), base AS (
 SELECT l.id, l.canonical_address AS address,l.city_id,l.neighborhood_id AS neighborhood_uuid,
 n.slug AS neighborhood_id,n.name_he AS neighborhood,c.name_he AS city,l.url,l.last_seen_at,l.first_seen_at,
 s.asking_price_nis::float8 AS asking_price,s.area_sqm::float8 AS sqm,s.rooms::float8 AS rooms,s.floor::text AS floor,s.observed_at,
 (s.asking_price_nis/nullif(s.area_sqm,0))::float8 AS price_sqm,
 coalesce(m.comp_count,0)::int AS comp_count,m.latest_comp_date,m.comp_pp_sqm::float8,
 coalesce(r.projects,0)::int AS verified_renewal_projects,r.project_name,r.renewal_status,r.renewal_source,
 CASE WHEN sig.snapshot_count>=2 AND sig.observed_span_days>=1 THEN sig.total_reduction_pct::float8 END AS reduction_pct,
 CASE WHEN sig.snapshot_count>=2 AND sig.observed_span_days>=1 THEN floor(sig.observed_span_days)::int END AS days_on_market,
 CASE WHEN sig.snapshot_count>=2 AND sig.observed_span_days>=1 THEN sig.original_asking_price::float8 END AS original_price,
 sig.snapshot_count AS price_points,
 EXISTS(SELECT 1 FROM asset_subscriptions a WHERE a.entity_type='listing' AND a.entity_id=l.id) AS manual_flag,
 (l.last_seen_at BETWEEN now()-interval '7 days' AND now() AND s.observed_at BETWEEN now()-interval '7 days' AND now()) AS fresh,
 (l.neighborhood_id IS NOT NULL AND l.city_id IS NOT NULL AND nullif(trim(l.url),'') IS NOT NULL AND s.asking_price_nis BETWEEN 100000 AND 30000000 AND s.area_sqm BETWEEN 15 AND 500 AND s.rooms BETWEEN 1 AND 10) AS complete
 FROM listings l
 LEFT JOIN latest s ON s.listing_id=l.id
 LEFT JOIN neighborhoods n ON n.id=l.neighborhood_id AND n.city_id=l.city_id
 LEFT JOIN cities c ON c.id=l.city_id
 LEFT JOIN buildings b ON b.id=l.building_id AND b.city_id=l.city_id
 LEFT JOIN listing_seller_signals sig ON sig.listing_id=l.id
 LEFT JOIN LATERAL (
   SELECT count(*) AS comp_count,max(t.deal_date) AS latest_comp_date,percentile_cont(.5) WITHIN GROUP(ORDER BY t.pp) AS comp_pp_sqm
   FROM (SELECT DISTINCT ON (deal_date,amount_nis,area_sqm,rooms,coalesce(parcel_id::text,address_text,id::text))
        deal_date,coalesce(normalized_pp_sqm,pp_sqm) AS pp
     FROM comparable_transactions
     WHERE is_comparable IS TRUE AND neighborhood_id=n.id AND city_id=l.city_id
       AND nature='דירה בבית קומות'
       AND deal_date BETWEEN current_date-interval '18 months' AND current_date
       AND area_sqm BETWEEN s.area_sqm*.8 AND s.area_sqm*1.2
       AND abs(rooms-s.rooms)<=.5
       AND coalesce(normalized_pp_sqm,pp_sqm) BETWEEN 3000 AND 100000
       AND (ownership_fraction IS NULL OR ownership_fraction>=1)
     ORDER BY deal_date,amount_nis,area_sqm,rooms,coalesce(parcel_id::text,address_text,id::text),id) t
 ) m ON true
 LEFT JOIN LATERAL (
   SELECT count(*) AS projects,(array_agg(rp.project_name ORDER BY rp.id))[1] AS project_name,
     (array_agg(rp.status ORDER BY rp.id))[1] AS renewal_status,(array_agg(ra.source_url ORDER BY rp.id))[1] AS renewal_source
   FROM renewal_projects rp
   JOIN LATERAL (SELECT source_url FROM renewal_project_addresses a
      WHERE a.project_id=rp.id AND a.membership='verified' AND nullif(trim(a.source_url),'') IS NOT NULL
      AND nullif(trim(a.house_number),'') IS NOT NULL
      AND regexp_replace(trim(a.street_name||' '||a.house_number),'[[:space:]]+',' ','g')=regexp_replace(trim(l.canonical_address),'[[:space:]]+',' ','g')
      LIMIT 1) ra ON true
   WHERE rp.city_id=l.city_id
 ) r ON true
 WHERE l.status='active'
), metrics AS (
 SELECT *, CASE WHEN comp_count>=5 AND latest_comp_date>=current_date-interval '12 months' AND comp_pp_sqm>0 THEN sqm*comp_pp_sqm END AS adjusted_value,
 CASE WHEN comp_count>=5 AND latest_comp_date>=current_date-interval '12 months' AND comp_pp_sqm>0 THEN 100*(1-price_sqm/comp_pp_sqm) END AS discount_pct
 FROM base
), signals AS (
 SELECT *, CASE WHEN NOT coalesce(fresh,false) THEN 'stale'
 WHEN NOT coalesce(complete,false) OR neighborhood_id IS NULL THEN 'incomplete'
 WHEN discount_pct IS NULL THEN 'insufficient_comps'
 WHEN discount_pct>=12 THEN 'opportunity'
 WHEN verified_renewal_projects>0 AND discount_pct>=5 THEN 'opportunity'
 WHEN reduction_pct>=5 AND discount_pct>=5 THEN 'opportunity'
 ELSE 'watch' END AS opportunity_status
 FROM metrics
)
SELECT *, 'edge-evidence-v1'::text AS model_version,
 CASE WHEN opportunity_status IN ('opportunity','watch') THEN
 round(greatest(0,least(100,45+greatest(-30,least(35,discount_pct*2))+
 CASE WHEN verified_renewal_projects>0 THEN 12 ELSE 0 END+
 CASE WHEN reduction_pct>=5 THEN 8 ELSE 0 END+
 CASE WHEN comp_count>=10 THEN 5 ELSE 0 END)))::int END AS score,
 (opportunity_status='opportunity') AS system_flag,
 CASE WHEN discount_pct IS NULL THEN 'insufficient' WHEN comp_count>=10 THEN 'high' ELSE 'medium' END AS confidence,
 CASE WHEN days_on_market IS NULL THEN 'לא ידוע' WHEN reduction_pct>=5 THEN 'נצפתה הורדת מחיר' ELSE 'נדרש אימות' END AS seller_motivation,
 array_remove(ARRAY[CASE WHEN NOT coalesce(fresh,false) THEN 'stale_listing' END,CASE WHEN NOT coalesce(complete,false) OR neighborhood_id IS NULL THEN 'missing_required_fields' END,CASE WHEN discount_pct IS NULL THEN 'insufficient_matched_transactions' END,CASE WHEN verified_renewal_projects=0 THEN 'no_verified_building_renewal' END],NULL) AS quality_flags
FROM signals;
