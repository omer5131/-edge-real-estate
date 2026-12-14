CREATE TABLE IF NOT EXISTS edge_research_evidence (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 market text NOT NULL CHECK(market IN ('sale','rent')),
 listing_id text NOT NULL CHECK(length(listing_id) BETWEEN 1 AND 128),
 task_key text NOT NULL CHECK(task_key IN ('source_reference','verify_activity','address_identity','neighborhood_mapping','property_details','sales_comparables','rent_evidence','renewal_membership','financial_inputs')),
 source_url text NOT NULL CHECK(source_url ~ '^https://[^/[:space:]@]+(/|$)' AND length(source_url)<=2000),
 source_kind text NOT NULL CHECK(source_kind IN ('indexed_listing','other_listing','official_planning','official_statistics','official_transactions','archive','manual_reference')),
 relation text NOT NULL CHECK(relation IN ('exact_listing_id','address_attributes_match','street_context','neighborhood_context','city_context','unresolved')),
 facts jsonb NOT NULL CHECK(jsonb_typeof(facts)='object' AND facts<>'{}'::jsonb AND octet_length(facts::text)<=12000),
 source_date date,
 retrieved_at timestamptz NOT NULL DEFAULT now(),
 note text NOT NULL CHECK(length(note) BETWEEN 1 AND 1500),
 evidence_key text GENERATED ALWAYS AS (md5(source_url||'|'||source_kind||'|'||relation||'|'||facts::text)) STORED,
 UNIQUE NULLS NOT DISTINCT(market,listing_id,task_key,evidence_key,source_date)
);

CREATE TABLE IF NOT EXISTS edge_research_attempts (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 market text NOT NULL CHECK(market IN ('sale','rent')),
 listing_id text NOT NULL,
 task_key text NOT NULL,
 worker text NOT NULL CHECK(worker IN ('listing_research','planning_research','market_research')),
 outcome text NOT NULL CHECK(outcome IN ('evidence_saved','no_new_evidence','source_blocked','manual_required')),
 attempted_at timestamptz NOT NULL DEFAULT now(),
 note text NOT NULL CHECK(length(note)<=1000)
);
CREATE INDEX IF NOT EXISTS edge_research_attempts_lookup ON edge_research_attempts(market,listing_id,task_key,attempted_at DESC);
CREATE OR REPLACE VIEW edge_research_work_queue_v1 AS
WITH work AS MATERIALIZED (
 SELECT q.*,s.city,s.neighborhood,s.address,s.url,s.price,s.area_sqm,s.rooms,s.verified_live,a.evidence_score,a.price_attractiveness,
 CASE WHEN q.task_key='renewal_membership' THEN 'planning_research' WHEN q.task_key IN ('sales_comparables','rent_evidence') THEN 'market_research' ELSE 'listing_research' END worker,
 w.review_state, n.is_focus
 FROM edge_candidate_research_queue_v1 q JOIN edge_listing_screening_v1 s USING(market,listing_id)
 JOIN edge_candidate_assessment_v1 a USING(market,listing_id)
 LEFT JOIN edge_candidate_workbench w USING(market,listing_id)
 LEFT JOIN neighborhoods n ON n.id=s.neighborhood_id
 WHERE (s.screening_decision IN ('review_priority_unverified','review_priority_verified') OR w.review_state IN ('watching','researching'))
 AND w.review_state IS DISTINCT FROM 'rejected' AND q.task_key<>'financial_inputs'
), latest AS (
 SELECT DISTINCT ON(market,listing_id,task_key) market,listing_id,task_key,attempted_at,outcome FROM edge_research_attempts ORDER BY market,listing_id,task_key,attempted_at DESC,id DESC
)
SELECT w.*,l.attempted_at last_attempt,l.outcome last_outcome,
 (SELECT count(*)::int FROM edge_research_evidence e WHERE e.market=w.market AND e.listing_id=w.listing_id AND e.task_key=w.task_key) evidence_count,
 (l.attempted_at IS NULL OR l.attempted_at<now()-CASE WHEN l.outcome IN ('source_blocked','manual_required') THEN interval '7 days' ELSE interval '2 days' END) eligible
FROM work w LEFT JOIN latest l USING(market,listing_id,task_key);
