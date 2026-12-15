CREATE TABLE IF NOT EXISTS edge_manual_research_candidates (
 listing_id text PRIMARY KEY CHECK(listing_id ~ '^manual-[0-9a-f-]{36}$'),
 city text NOT NULL CHECK(length(trim(city)) BETWEEN 1 AND 100),
 address text NOT NULL CHECK(length(trim(address)) BETWEEN 1 AND 180),
 neighborhood text CHECK(length(neighborhood)<=120),
 url text CHECK(url ~ '^https://[^/[:space:]@]+(/|$)' AND length(url)<=2000),
 price numeric CHECK(price BETWEEN 100000 AND 50000000),
 area_sqm numeric CHECK(area_sqm BETWEEN 15 AND 500),
 rooms numeric CHECK(rooms BETWEEN 1 AND 15),
 floor text CHECK(length(floor)<=30),
 property_type text CHECK(property_type IN ('apartment','other')),
 created_at timestamptz NOT NULL DEFAULT now()
);
DO $migration$
DECLARE def text;
BEGIN
 def:=pg_get_viewdef('edge_listing_screening_v1'::regclass,true);
 IF position('edge_manual_research_candidates' in def)=0 THEN
  IF position('FROM legacy' || chr(10) || '        ), keys AS (' in def)=0 THEN RAISE EXCEPTION 'Unexpected screening definition'; END IF;
  def:=replace(def,'FROM legacy'||chr(10)||'        ), keys AS (',
  'FROM legacy
  UNION ALL SELECT ''sale''::text,m.listing_id,m.city,m.neighborhood,m.address,m.price,m.rooms,m.area_sqm,m.floor,m.url,''manual''::text,m.url,m.created_at,NULL::timestamptz,NULL::text,false,''manual_research''::text,jsonb_strip_nulls(jsonb_build_object(''property_type'',m.property_type,''source'',''user_entered'')) FROM edge_manual_research_candidates m
        ), keys AS (');
  EXECUTE 'CREATE OR REPLACE VIEW edge_listing_screening_v1 AS '||def;
 END IF;
 def:=pg_get_viewdef('edge_focused_research_v1'::regclass,true);
 IF position('WHEN b.review_state = ''researching''::text THEN 0' in def)=0 THEN
  IF position('WHEN b.review_state = ANY (ARRAY[''watching''::text, ''researching''::text]) THEN 1' in def)=0 THEN RAISE EXCEPTION 'Unexpected research definition'; END IF;
  def:=replace(def,'WHEN b.review_state = ANY (ARRAY[''watching''::text, ''researching''::text]) THEN 1','WHEN b.review_state = ''researching''::text THEN 0 WHEN b.review_state = ''watching''::text THEN 1');
  def:=replace(def,'CASE research_tier','CASE research_tier WHEN 0 THEN ''user_priority''::text');
  EXECUTE 'CREATE OR REPLACE VIEW edge_focused_research_v1 AS '||def;
 END IF;
END $migration$;
