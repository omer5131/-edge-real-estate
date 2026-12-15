-- Only historic closed sales are cached. Live inventory, evidence and watch state remain live.
CREATE MATERIALIZED VIEW IF NOT EXISTS edge_archive_comparables_cache_v1 AS
SELECT source_key,city_id,gush,helka,sub_chelka,neighborhood_id,deal_date,amount_nis,area_sqm,rooms,price_sqm,quality_state
FROM edge_archive_transaction_candidates_v1 WHERE quality_state='comparison_candidate';
CREATE UNIQUE INDEX IF NOT EXISTS edge_archive_comparables_cache_key ON edge_archive_comparables_cache_v1(source_key);
CREATE INDEX IF NOT EXISTS edge_archive_comparables_cache_area_date ON edge_archive_comparables_cache_v1(neighborhood_id,deal_date DESC);
CREATE TABLE IF NOT EXISTS edge_archive_cache_health (id integer PRIMARY KEY CHECK(id=1),refreshed_at timestamptz NOT NULL,row_count integer NOT NULL);
INSERT INTO edge_archive_cache_health SELECT 1,now(),count(*)::int FROM edge_archive_comparables_cache_v1 ON CONFLICT(id) DO UPDATE SET refreshed_at=excluded.refreshed_at,row_count=excluded.row_count;
DO $migration$
DECLARE v text; def text;
BEGIN
 FOREACH v IN ARRAY ARRAY['edge_listing_screening_v1','edge_research_sales_v1'] LOOP
  def:=pg_get_viewdef(('public.'||v)::regclass,true);
  IF position('edge_archive_transaction_candidates_v1' in def)>0 THEN
   EXECUTE 'CREATE OR REPLACE VIEW public.'||quote_ident(v)||' AS '||replace(def,'edge_archive_transaction_candidates_v1','edge_archive_comparables_cache_v1');
  ELSIF position('edge_archive_comparables_cache_v1' in def)=0 THEN
   RAISE EXCEPTION 'Unexpected archive dependency for %',v;
  END IF;
 END LOOP;
END $migration$;
