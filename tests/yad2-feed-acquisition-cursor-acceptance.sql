-- Read-only acceptance checks: independent acquisition progress must not claim verification.
SELECT p.scope_id,p.url,p.observed_rows,p.distinct_listing_ids,p.invalid_rows,p.unstaged_rows,p.awaiting_detail_rows
FROM edge_yad2_feed_page_progress_v1 p
WHERE p.scope_id='recent-haifa-sale' ORDER BY p.collected_at;
SELECT c.scope_id,c.next_feed_url,s.cursor_url AS verified_cursor,c.saved_pages_ahead_of_verified_cursor,c.feed_status,s.last_completed_at
FROM edge_yad2_feed_acquisition_cursor_v1 c JOIN yad2_crawl_scopes s ON s.id=c.scope_id;
-- Must return zero rows: an unvisited feed cursor cannot point at a page already saved in this cycle.
SELECT c.scope_id,c.next_feed_url FROM edge_yad2_feed_acquisition_cursor_v1 c
JOIN edge_yad2_feed_page_progress_v1 p ON p.scope_id=c.scope_id AND p.crawl_id=c.cycle_id AND p.url=c.next_feed_url
WHERE c.feed_status='next_feed_page_not_yet_saved';
