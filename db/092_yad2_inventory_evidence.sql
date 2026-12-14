CREATE TABLE IF NOT EXISTS edge_yad2_observations (
 market text NOT NULL CHECK(market IN ('sale','rent')),
 listing_id text NOT NULL,
 source_url text NOT NULL CHECK(source_url ~ '^https://(www\.)?yad2\.co\.il/realestate/item/'),
 observation_kind text NOT NULL CHECK(observation_kind IN ('search_index','cached_feed','live_feed','live_detail')),
 source_observed_at timestamptz,
 retrieved_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 evidence jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(evidence)='object'),
 observation_key text NOT NULL,
 PRIMARY KEY(market,listing_id,observation_key),
 CHECK(observation_kind NOT IN ('live_feed','live_detail') OR source_observed_at IS NOT NULL),
 CHECK(source_observed_at IS NULL OR source_observed_at<=retrieved_at)
);
CREATE INDEX IF NOT EXISTS edge_yad2_observations_recent ON edge_yad2_observations(market,listing_id,source_observed_at DESC);
CREATE OR REPLACE VIEW edge_yad2_field_coverage_v1 AS
SELECT market,state,count(*) AS records,
 count(*) FILTER(WHERE payload->>'price' IS NOT NULL) AS price_present,
 count(*) FILTER(WHERE payload->>'area_sqm' IS NOT NULL) AS area_present,
 count(*) FILTER(WHERE payload->>'rooms' IS NOT NULL) AS rooms_present,
 count(*) FILTER(WHERE payload->>'address' IS NOT NULL) AS address_present,
 count(*) FILTER(WHERE payload->>'description' IS NOT NULL) AS description_present,
 count(*) FILTER(WHERE payload->>'published_at' IS NOT NULL) AS publication_present,
 count(*) FILTER(WHERE payload->>'latitude' IS NOT NULL AND payload->>'longitude' IS NOT NULL) AS coordinates_present,
 count(*) FILTER(WHERE jsonb_typeof(payload->'amenities')='object') AS amenities_present,
 count(*) FILTER(WHERE jsonb_typeof(payload->'property_details')='object') AS details_present
FROM yad2_source_records GROUP BY market,state;
CREATE OR REPLACE VIEW edge_yad2_inventory_quality_v1 AS
WITH observations AS (
 SELECT market,listing_id,max(source_observed_at) FILTER(WHERE observation_kind='live_detail') AS last_live_detail_at,
 max(source_observed_at) FILTER(WHERE observation_kind='live_feed') AS last_live_feed_at,
 max(retrieved_at) AS last_retrieved_at FROM edge_yad2_observations GROUP BY 1,2
), ids AS (
 SELECT market,listing_id FROM yad2_source_records UNION SELECT market,listing_id FROM yad2_dataset UNION SELECT market,listing_id FROM observations
)
SELECT i.market,i.listing_id,s.state AS staging_state,d.status AS dataset_status,o.last_live_detail_at,o.last_live_feed_at,o.last_retrieved_at,
 CASE WHEN o.last_live_detail_at>=now()-interval '7 days' AND d.status='active' THEN 'detail_recent'
 WHEN o.last_live_feed_at>=now()-interval '7 days' THEN 'feed_only'
 WHEN o.last_live_detail_at IS NOT NULL THEN 'detail_stale'
 WHEN s.state='awaiting_detail' THEN 'unverified_discovery' ELSE 'legacy_unverified' END AS quality_state
FROM ids i LEFT JOIN yad2_source_records s USING(market,listing_id)
LEFT JOIN yad2_dataset d USING(market,listing_id) LEFT JOIN observations o USING(market,listing_id);
