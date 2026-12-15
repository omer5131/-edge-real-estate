CREATE OR REPLACE VIEW edge_research_work_queue_v1 AS
 WITH work AS MATERIALIZED (
         SELECT q.market,
            q.listing_id,
            q.task_key,
            q.priority,
            q.label,
            q.required_evidence,
            s.city,
            s.neighborhood,
            s.address,
            s.url,
            s.price,
            s.area_sqm,
            s.rooms,
            s.verified_live,
            a.evidence_score,
            a.price_attractiveness,
                CASE
                    WHEN q.task_key = 'renewal_membership'::text THEN 'planning_research'::text
                    WHEN q.task_key = ANY (ARRAY['sales_comparables'::text, 'rent_evidence'::text]) THEN 'market_research'::text
                    ELSE 'listing_research'::text
                END AS worker,
            w_1.review_state,
            n.is_focus
           FROM edge_candidate_research_queue_v1 q
             JOIN edge_listing_screening_v1 s USING (market, listing_id)
             JOIN edge_candidate_assessment_v1 a USING (market, listing_id)
             LEFT JOIN edge_candidate_workbench w_1 USING (market, listing_id)
             LEFT JOIN neighborhoods n ON n.id = s.neighborhood_id
          WHERE (EXISTS(SELECT 1 FROM edge_focused_research_v1 f WHERE f.market=s.market AND f.listing_id=s.listing_id) OR (w_1.review_state = ANY (ARRAY['watching'::text, 'researching'::text]))) AND w_1.review_state IS DISTINCT FROM 'rejected'::text AND q.task_key <> 'financial_inputs'::text
        ), latest AS (
         SELECT DISTINCT ON (edge_research_attempts.market, edge_research_attempts.listing_id, edge_research_attempts.task_key) edge_research_attempts.market,
            edge_research_attempts.listing_id,
            edge_research_attempts.task_key,
            edge_research_attempts.attempted_at,
            edge_research_attempts.outcome
           FROM edge_research_attempts
          ORDER BY edge_research_attempts.market, edge_research_attempts.listing_id, edge_research_attempts.task_key, edge_research_attempts.attempted_at DESC, edge_research_attempts.id DESC
        )
 SELECT w.market,
    w.listing_id,
    w.task_key,
    w.priority,
    w.label,
    w.required_evidence,
    w.city,
    w.neighborhood,
    w.address,
    w.url,
    w.price,
    w.area_sqm,
    w.rooms,
    w.verified_live,
    w.evidence_score,
    w.price_attractiveness,
    w.worker,
    w.review_state,
    w.is_focus,
    l.attempted_at AS last_attempt,
    l.outcome AS last_outcome,
    ( SELECT count(*)::integer AS count
           FROM edge_research_evidence e
          WHERE e.market = w.market AND e.listing_id = w.listing_id AND e.task_key = w.task_key) AS evidence_count,
    l.attempted_at IS NULL OR l.attempted_at < (now() -
        CASE
            WHEN l.outcome = ANY (ARRAY['source_blocked'::text, 'manual_required'::text]) THEN '7 days'::interval
            ELSE '2 days'::interval
        END) AS eligible
   FROM work w
     LEFT JOIN latest l USING (market, listing_id, task_key);