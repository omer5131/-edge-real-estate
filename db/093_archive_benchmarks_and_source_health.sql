CREATE OR REPLACE VIEW edge_archive_matched_listing_benchmarks_v1 AS
WITH tx AS (
 SELECT DISTINCT ON (city_id,gush,helka,coalesce(sub_chelka,''),deal_date,amount_nis,area_sqm,rooms)
 city_id,neighborhood_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,price_sqm,source_key
 FROM edge_archive_transaction_candidates_v1
 WHERE quality_state='comparison_candidate' AND deal_date BETWEEN current_date-interval '18 months' AND current_date
 ORDER BY city_id,gush,helka,coalesce(sub_chelka,''),deal_date,amount_nis,area_sqm,rooms,source_key
), latest AS (
 SELECT DISTINCT ON(listing_id) listing_id,asking_price_nis,area_sqm,rooms,observed_at
 FROM listing_snapshots ORDER BY listing_id,observed_at DESC,id DESC
)
SELECT l.id listing_id,l.neighborhood_id,l.city_id,s.asking_price_nis,s.area_sqm,s.rooms,s.observed_at,
 m.matched_count,m.latest_deal_date,m.median_pp_sqm,
 CASE WHEN m.matched_count>=5 AND m.latest_deal_date>=current_date-interval '12 months' THEN s.area_sqm*m.median_pp_sqm END AS estimate_nis,
 CASE WHEN m.matched_count>=5 AND m.latest_deal_date>=current_date-interval '12 months' AND s.asking_price_nis>0 THEN 100*(1-s.asking_price_nis/nullif(s.area_sqm*m.median_pp_sqm,0)) END AS discount_pct,
 'OVER archived tax authority transactions; not current asking prices'::text AS benchmark_source,
 (SELECT last_success_at FROM over_datasets WHERE dataset_id='fd06f5ae-8a4f-4120-b275-8a514ad23499') AS archive_last_sync
FROM listings l JOIN latest s ON s.listing_id=l.id
LEFT JOIN LATERAL (
 SELECT count(*)::int matched_count,max(t.deal_date) latest_deal_date,percentile_cont(.5) WITHIN GROUP(ORDER BY t.price_sqm) median_pp_sqm
 FROM tx t WHERE t.city_id=l.city_id AND t.neighborhood_id=l.neighborhood_id
 AND t.area_sqm BETWEEN s.area_sqm*.8 AND s.area_sqm*1.2 AND abs(t.rooms-s.rooms)<=.5
) m ON true WHERE l.status='active';
CREATE OR REPLACE VIEW edge_over_source_health_v1 AS
SELECT dataset_id,title,enabled,status,row_count,last_success_at,last_checked_at,
 CASE WHEN last_error ~* 'HTTP 401|HTTP 403' THEN 'authorization_or_access_required'
 WHEN status='failed' THEN 'refresh_failed'
 WHEN last_success_at IS NULL THEN 'never_synced'
 WHEN last_success_at<now()-interval '7 days' THEN 'stale'
 ELSE 'recent' END AS quality_state,last_error
FROM over_datasets;
