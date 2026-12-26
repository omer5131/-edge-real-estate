CREATE OR REPLACE VIEW edge_yad2_public_observation_v1 AS
WITH valid AS (
 SELECT market,listing_id,source_url,observation_kind,source_observed_at,retrieved_at,payload,evidence,observation_key
 FROM edge_yad2_observations
 WHERE observation_kind IN ('live_feed','live_detail')
 AND evidence->>'identity_verified'='true'
 AND source_observed_at IS NOT NULL AND source_observed_at<=now()
 AND retrieved_at>=source_observed_at
 AND source_url ~ '^https://(www\.)?yad2\.co\.il/realestate/item/([a-zA-Z0-9_-]+/)?[a-zA-Z0-9_-]+/?(\?.*)?$'
 AND regexp_replace(split_part(source_url,'?',1),'^.*/([^/]+)/?$','\1')=listing_id
), details AS (
 SELECT DISTINCT ON (market,listing_id) * FROM valid WHERE observation_kind='live_detail'
 ORDER BY market,listing_id,source_observed_at DESC,retrieved_at DESC,observation_key DESC
), feeds AS (
 SELECT DISTINCT ON (market,listing_id) * FROM valid WHERE observation_kind='live_feed' AND evidence->>'source_access'='public_browser_manual'
 ORDER BY market,listing_id,source_observed_at DESC,retrieved_at DESC,observation_key DESC
)
SELECT COALESCE(d.market,f.market) market,COALESCE(d.listing_id,f.listing_id) listing_id,
 CASE WHEN d.evidence->>'source_access'='public_browser_manual' AND d.evidence->>'active_verified'='true' THEN
  CASE WHEN d.source_observed_at>=now()-interval '7 days' THEN 'public_detail_recent' ELSE 'public_detail_old' END
 WHEN d.listing_id IS NULL AND f.listing_id IS NOT NULL THEN
  CASE WHEN f.source_observed_at>=now()-interval '7 days' THEN 'public_feed_recent' ELSE 'public_feed_old' END
 ELSE 'public_availability_unconfirmed' END AS public_observation_state,
 CASE WHEN d.evidence->>'source_access'='public_browser_manual' THEN d.source_observed_at END AS public_detail_at,
 f.source_observed_at AS public_feed_at,
 CASE WHEN d.evidence->>'source_access'='public_browser_manual' THEN d.source_url ELSE f.source_url END AS public_source_url,
 CASE WHEN d.evidence->>'source_access'='public_browser_manual' AND d.evidence->>'active_verified'='true'
       AND d.payload->>'price' ~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' THEN (d.payload->>'price')::numeric END AS public_observed_price
FROM details d FULL JOIN feeds f USING(market,listing_id)
WHERE d.evidence->>'source_access'='public_browser_manual' OR f.listing_id IS NOT NULL;
