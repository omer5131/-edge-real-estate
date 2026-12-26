CREATE OR REPLACE VIEW edge_yad2_feed_page_progress_v1 AS
WITH observations AS (
 SELECT p.id AS page_id,p.scope_id,p.crawl_id,p.url,p.collected_at,p.completed_at,p.payload->>'next_url' AS next_url,s.market,
 x.raw,substring(x.raw->>'url' FROM '^https://www\.yad2\.co\.il/realestate/item/(?:[a-z0-9-]+/)?([a-z0-9]{8})(?:[/?#].*)?$') AS token
 FROM yad2_source_pages p JOIN yad2_crawl_scopes s ON s.id=p.scope_id
 LEFT JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(p.payload->'listings')='array' THEN p.payload->'listings' ELSE '[]'::jsonb END) x(raw) ON true
 WHERE p.provider='agent-browser' AND p.payload->>'page_valid'='true'
)
SELECT o.page_id,o.scope_id,o.crawl_id,o.url,o.collected_at,o.completed_at,o.next_url,o.market,
 count(o.raw) AS observed_rows,count(DISTINCT o.token) AS distinct_listing_ids,
 count(*) FILTER (WHERE o.raw IS NOT NULL AND (o.token IS NULL OR (o.raw ? 'listing_id' AND o.raw->>'listing_id' IS DISTINCT FROM o.token))) AS invalid_rows,
 count(*) FILTER (WHERE o.token IS NOT NULL AND r.listing_id IS NULL AND d.listing_id IS NULL) AS unstaged_rows,
 count(*) FILTER (WHERE r.state='awaiting_detail') AS awaiting_detail_rows
 FROM observations o LEFT JOIN yad2_source_records r ON r.market=o.market AND r.listing_id=o.token
 LEFT JOIN yad2_dataset d ON d.market=o.market AND d.listing_id=o.token
 GROUP BY 1,2,3,4,5,6,7,8;
CREATE OR REPLACE VIEW edge_yad2_feed_acquisition_cursor_v1 AS
WITH RECURSIVE chain AS (
 SELECT s.id AS scope_id,s.market,s.cycle_id,s.cursor_url AS candidate_url,ARRAY[]::text[] AS visited,0 AS advances
 FROM yad2_crawl_scopes s WHERE s.enabled AND s.cycle_id IS NOT NULL AND s.cursor_url IS NOT NULL
 UNION ALL
 SELECT c.scope_id,c.market,c.cycle_id,p.next_url,c.visited||c.candidate_url,c.advances+1
 FROM chain c JOIN LATERAL (
 SELECT p.* FROM edge_yad2_feed_page_progress_v1 p
 WHERE p.scope_id=c.scope_id AND p.crawl_id=c.cycle_id AND p.url=c.candidate_url
 ORDER BY p.collected_at DESC LIMIT 1) p ON true
 WHERE c.advances<250 AND p.observed_rows>0 AND p.invalid_rows=0 AND p.unstaged_rows=0
 AND (p.next_url IS NULL OR (
 p.next_url<>c.candidate_url AND NOT p.next_url=ANY(c.visited)
 AND regexp_replace(regexp_replace(p.next_url,'([?&])page=[0-9]+(&|$)','\1'),'[?&]$','') =
 regexp_replace(regexp_replace(c.candidate_url,'([?&])page=[0-9]+(&|$)','\1'),'[?&]$','')))
)
SELECT DISTINCT ON (scope_id) scope_id,market,cycle_id,candidate_url AS next_feed_url,advances AS saved_pages_ahead_of_verified_cursor,
 CASE WHEN candidate_url IS NULL THEN 'feed_end_observed_not_verification_complete'
 WHEN advances=250 THEN 'chain_limit_review'
 WHEN EXISTS (SELECT 1 FROM edge_yad2_feed_page_progress_v1 p WHERE p.scope_id=chain.scope_id AND p.crawl_id=chain.cycle_id AND p.url=chain.candidate_url) THEN 'saved_page_requires_staging_or_review'
 ELSE 'next_feed_page_not_yet_saved' END AS feed_status
FROM chain ORDER BY scope_id,advances DESC;