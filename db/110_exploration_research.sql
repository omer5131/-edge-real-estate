CREATE OR REPLACE VIEW edge_exploration_candidates_v1 AS
WITH attempts AS (
 SELECT market,listing_id,max(attempted_at) last_attempt,count(*)::int attempt_count
 FROM edge_research_attempts GROUP BY market,listing_id
), pool AS (
 SELECT s.market,s.listing_id,s.city,s.neighborhood,s.address,s.price,s.area_sqm,s.rooms,s.url,
 s.source_url_kind,s.comp_count,s.latest_comp_date,s.collected_at,
 coalesce(n.is_focus,false) is_focus,
 (s.address ~ '\s[0-9]+[א-ת]?$') IS TRUE has_house_number,
 (s.price>0 AND s.area_sqm>0 AND s.rooms>0) IS TRUE basic_fields,
 a.last_attempt,coalesce(a.attempt_count,0) attempt_count
 FROM edge_listing_screening_v1 s
 LEFT JOIN edge_focused_research_v1 f USING(market,listing_id)
 LEFT JOIN edge_candidate_workbench w USING(market,listing_id)
 LEFT JOIN neighborhoods n ON n.id=s.neighborhood_id
 LEFT JOIN attempts a USING(market,listing_id)
 WHERE s.market='sale' AND s.initial_score IS NULL AND f.listing_id IS NULL
 AND w.review_state IS DISTINCT FROM 'rejected'
)
SELECT p.*,row_number() OVER (PARTITION BY CASE lower(trim(coalesce(city,''))) WHEN 'haifa' THEN 'חיפה' WHEN 'netanya' THEN 'נתניה' WHEN 'petah tikva' THEN 'פתח תקווה' ELSE coalesce(city,'') END ORDER BY last_attempt ASC NULLS FIRST,is_focus DESC,has_house_number DESC,basic_fields DESC,collected_at DESC NULLS LAST,listing_id) city_rank
FROM pool p;
DO $migration$
DECLARE def text; marker text;
BEGIN
 def:=pg_get_viewdef('edge_research_work_queue_v1'::regclass,true);
 IF position('edge_exploration_candidates_v1' in def)=0 THEN
  marker:='OR (w_1.review_state = ANY (ARRAY[''watching''::text, ''researching''::text]))';
  IF position(marker in def)=0 THEN RAISE EXCEPTION 'Unexpected research queue definition'; END IF;
  def:=replace(def,marker,marker||' OR EXISTS(SELECT 1 FROM edge_exploration_candidates_v1 e WHERE e.market=s.market AND e.listing_id=s.listing_id)');
  EXECUTE 'CREATE OR REPLACE VIEW edge_research_work_queue_v1 AS '||def;
 END IF;
END $migration$;
CREATE OR REPLACE VIEW edge_research_dispatch_v1 AS
WITH candidates AS (
 SELECT q.*,CASE WHEN f.listing_id IS NOT NULL THEN 'focused' ELSE 'exploration' END research_lane,
 f.research_tier,e.city_rank,e.last_attempt candidate_last_attempt,
 row_number() OVER(PARTITION BY q.worker,q.market,q.listing_id ORDER BY q.last_attempt ASC NULLS FIRST,q.priority,q.task_key) candidate_task_rank
 FROM edge_research_work_queue_v1 q
 LEFT JOIN edge_focused_research_v1 f USING(market,listing_id)
 LEFT JOIN edge_exploration_candidates_v1 e USING(market,listing_id)
 WHERE q.eligible AND (f.listing_id IS NOT NULL OR (e.listing_id IS NOT NULL AND (q.worker='listing_research' OR (q.worker='planning_research' AND e.has_house_number AND nullif(trim(e.city),'') IS NOT NULL) OR (q.worker='market_research' AND e.area_sqm>0 AND e.rooms>0 AND nullif(trim(e.neighborhood),'') IS NOT NULL))))
), ranked AS (
 SELECT c.*,row_number() OVER(PARTITION BY worker,research_lane ORDER BY candidate_task_rank,
 research_tier ASC NULLS LAST,candidate_last_attempt ASC NULLS FIRST,CASE WHEN coalesce(is_focus,false) THEN 0 ELSE 1 END,city_rank ASC NULLS LAST,last_attempt ASC NULLS FIRST,priority,listing_id,task_key) lane_rank
 FROM candidates c
)
SELECT * FROM ranked;
