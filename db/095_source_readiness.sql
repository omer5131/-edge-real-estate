CREATE OR REPLACE VIEW edge_source_readiness_v1 AS
WITH y AS (
 SELECT s.id scope_id,s.market,s.config->'city_names'->>0 city,
 count(DISTINCT r.listing_id) discoveries,
 count(DISTINCT r.listing_id) FILTER(WHERE r.state='awaiting_detail') pending,
 max(r.collected_at) last_discovery,
 s.last_error,
 (SELECT count(DISTINCT o.listing_id) FROM edge_yad2_observations o
  JOIN yad2_dataset d USING(market,listing_id)
  WHERE o.market=s.market AND o.payload->>'city'=s.config->'city_names'->>0
   AND o.observation_kind='live_detail' AND o.source_observed_at BETWEEN now()-interval '7 days' AND now()
   AND o.evidence->>'identity_verified'='true' AND o.evidence->>'active_verified'='true'
   AND nullif(trim(o.evidence->>'license_reference'),'') IS NOT NULL
   AND nullif(trim(o.evidence->>'provider'),'') IS NOT NULL
   AND d.status='active' AND d.last_seen_at>=o.source_observed_at
   AND d.price>0 AND d.area_sqm>0 AND d.rooms>0 AND nullif(trim(d.address),'') IS NOT NULL
 ) verified_recent
 FROM yad2_crawl_scopes s LEFT JOIN yad2_source_records r ON r.scope_id=s.id
 WHERE s.enabled AND s.id IN ('recent-haifa-rent','recent-haifa-sale','recent-netanya-rent','recent-netanya-sale','recent-petah-tikva-rent','recent-petah-tikva-sale')
 GROUP BY s.id,s.market,s.config,s.last_error
), a AS (
 SELECT settlement_code,max(deal_date) last_deal,max(_edge_seen_at) archive_seen,
 count(*) FILTER(WHERE quality_state='comparison_candidate') usable
 FROM edge_archive_transaction_candidates_v1 GROUP BY 1
)
SELECT 'yad2'::text provider,scope_id,city,market,discoveries AS historical_or_discovered,pending,
 verified_recent,last_discovery AS latest_retrieval,NULL::timestamptz AS latest_source_observation,NULL::date latest_deal,
 CASE WHEN verified_recent=0 THEN 'blocked_no_verified_live_details' ELSE 'partial_verified_coverage' END AS readiness,
 false AS full_coverage_verified,last_error
FROM y
UNION ALL
SELECT 'over','city-'||s.city_code,CASE s.city_code WHEN '4000' THEN 'חיפה' WHEN '7400' THEN 'נתניה' ELSE 'פתח תקווה' END,'closed_sales',
 COALESCE(a.usable,0),NULL::bigint,NULL::bigint,s.last_attempt_at,
 a.archive_seen,a.last_deal,
 CASE WHEN s.last_success_at IS NULL THEN 'historical_only_unverified_sync'
 WHEN a.last_deal IS NULL OR a.last_deal<current_date-90 THEN 'stale_transactions'
 ELSE 'partial_coverage_unverified' END,
 false,s.last_error
FROM edge_over_city_sync_state s LEFT JOIN a ON a.settlement_code=s.city_code;
