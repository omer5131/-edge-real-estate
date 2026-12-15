-- Reviewed evidence is deliberately separate from automatically collected claims.
CREATE TABLE IF NOT EXISTS edge_reviewed_candidate_facts (
 id bigserial PRIMARY KEY,
 evidence_id bigint NOT NULL REFERENCES edge_research_evidence(id),
 market text NOT NULL CHECK(market='sale'),
 listing_id text NOT NULL,
 city text NOT NULL,
 address text NOT NULL,
 fact_kind text NOT NULL CHECK(fact_kind IN ('property_type','planning_initiative')),
 fact_value jsonb NOT NULL CHECK(jsonb_typeof(fact_value)='object'),
 reviewer_note text NOT NULL CHECK(length(trim(reviewer_note)) BETWEEN 10 AND 2000),
 reviewed_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz,
 UNIQUE(evidence_id,fact_kind),
 CHECK(fact_kind<>'property_type' OR fact_value->>'property_type' IN ('apartment','other')),
 CHECK(fact_kind<>'planning_initiative' OR nullif(fact_value->>'plan_number','') IS NOT NULL)
);
-- Approval binds an existing source to the current exact listing/city/address.
-- No public mutation endpoint. Explicit type reconciliation only for exact listing evidence.
CREATE OR REPLACE VIEW edge_reviewed_candidate_facts_v1 AS
 SELECT f.*,e.source_url,e.source_kind,e.source_date,e.relation,e.note source_note
 FROM edge_reviewed_candidate_facts f JOIN edge_research_evidence e ON e.id=f.evidence_id
 AND e.market=f.market AND e.listing_id=f.listing_id
 WHERE f.revoked_at IS NULL
 AND ((f.fact_kind='property_type' AND e.task_key='property_details' AND e.relation='exact_listing_id'
 AND e.facts->>'property_type'=f.fact_value->>'property_type')
 OR (f.fact_kind='planning_initiative' AND e.task_key='renewal_membership' AND e.source_kind='official_planning'
 AND e.facts->>'candidate_address'=f.address AND e.facts->>'city'=f.city
 AND e.facts->>'plan_number'=f.fact_value->>'plan_number'));
-- Only mutually consistent, reviewed facts are effective. Preserve source data, and never change live verification.
DO $migration$
DECLARE def text;
BEGIN
 def:=pg_get_viewdef('edge_listing_screening_v1'::regclass,true);
 IF position('edge_reviewed_candidate_facts_v1' in def)=0 THEN
  IF position('ads AS MATERIALIZED (' in def)=0 OR position('FROM ads a' in def)=0 THEN RAISE EXCEPTION 'Unexpected screening definition'; END IF;
  def:=replace(def,'ads AS MATERIALIZED (','raw_ads AS MATERIALIZED (');
  def:=replace(def,'FROM ads a','FROM raw_ads a');
  -- Join reviewed type in the mapped CTE. Only fill missing/unrecognized type; never replace recognized conflicting type.
  IF position('a.payload,' in def)=0 THEN RAISE EXCEPTION 'Unexpected mapped payload definition'; END IF;
  def:=replace(def,'a.payload,', 'CASE WHEN a.payload->>''property_type'' IN (''דירה'',''apartment'',''other'') THEN a.payload ELSE coalesce(a.payload,''{}''::jsonb) || coalesce((SELECT jsonb_build_object(''property_type'',min(f.fact_value->>''property_type'')) FROM edge_reviewed_candidate_facts_v1 f WHERE f.fact_kind=''property_type'' AND f.market=a.market AND f.listing_id=a.listing_id AND f.city=a.city AND f.address=a.address HAVING count(DISTINCT f.fact_value->>''property_type'')=1),''{}''::jsonb) END AS payload,');
  EXECUTE 'CREATE OR REPLACE VIEW edge_listing_screening_v1 AS '||def;
 END IF;
END $migration$;
CREATE OR REPLACE VIEW edge_candidate_reviewed_planning_v1 AS
 SELECT DISTINCT f.market,f.listing_id,f.city,f.address,f.fact_value->>'plan_number' plan_number,
 f.fact_value->>'compound' compound,f.source_url,f.source_date,f.reviewed_at,f.reviewer_note
 FROM edge_reviewed_candidate_facts_v1 f
 WHERE f.fact_kind='planning_initiative';
-- Research routing can use documented historical municipal initiatives; investment score cannot.
DO $migration$
DECLARE def text; clause text;
BEGIN
 def:=pg_get_viewdef('edge_focused_research_v1'::regclass,true);
 IF position('edge_candidate_reviewed_planning_v1' in def)=0 THEN
  clause:='EXISTS(SELECT 1 FROM edge_candidate_reviewed_planning_v1 d WHERE d.market=b.market AND d.listing_id=b.listing_id AND d.city=b.city AND d.address=b.address)';
  IF position('WHEN b.renewal_matches > 0 THEN 2' in def)=0 THEN RAISE EXCEPTION 'Unexpected focused definition'; END IF;
  def:=replace(def,'WHEN b.renewal_matches > 0 THEN 2','WHEN b.renewal_matches > 0 THEN 2 WHEN '||clause||' THEN 2');
  def:=replace(def,'OR b.renewal_matches > 0 OR','OR b.renewal_matches > 0 OR '||clause||' OR');
  def:=replace(def,'WHEN 2 THEN ''official_address''::text','WHEN 2 THEN CASE WHEN renewal_matches>0 THEN ''official_address''::text ELSE ''documented_initiative''::text END');
  EXECUTE 'CREATE OR REPLACE VIEW edge_focused_research_v1 AS '||def;
 END IF;
END $migration$;
CREATE TABLE IF NOT EXISTS edge_candidate_assessment_history (
 id bigserial PRIMARY KEY, market text NOT NULL, listing_id text NOT NULL,
 captured_at timestamptz NOT NULL DEFAULT now(), state jsonb NOT NULL,
 UNIQUE(market,listing_id,captured_at)
);
CREATE INDEX IF NOT EXISTS edge_candidate_assessment_history_latest ON edge_candidate_assessment_history(market,listing_id,id DESC);
CREATE OR REPLACE FUNCTION edge_capture_assessment_changes() RETURNS integer LANGUAGE sql AS $fn$
 WITH current_state AS MATERIALIZED (
 SELECT s.market,s.listing_id,jsonb_build_object('initial_score',s.initial_score,'price_attractiveness',a.price_attractiveness,
 'evidence_score',a.evidence_score,'verified_live',s.verified_live,'comp_count',s.comp_count,
 'latest_comp_date',s.latest_comp_date,'renewal_matches',s.renewal_matches,'research_reason',f.research_reason,
 'screening_decision',s.screening_decision,'property_type',s.property_fields->>'property_type') state
 FROM edge_listing_screening_v1 s JOIN edge_candidate_assessment_v1 a USING(market,listing_id)
 LEFT JOIN edge_focused_research_v1 f USING(market,listing_id) WHERE s.market='sale'
 ), inserted AS (
 INSERT INTO edge_candidate_assessment_history(market,listing_id,state)
 SELECT c.market,c.listing_id,c.state FROM current_state c
 LEFT JOIN LATERAL(SELECT state FROM edge_candidate_assessment_history h WHERE h.market=c.market AND h.listing_id=c.listing_id ORDER BY id DESC LIMIT 1) h ON true
 WHERE h.state IS DISTINCT FROM c.state RETURNING 1
 ) SELECT count(*)::int FROM inserted;
$fn$;
