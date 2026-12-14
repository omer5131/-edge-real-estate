CREATE OR REPLACE VIEW edge_candidate_assessment_v1 AS
WITH base AS (
 SELECT s.market,s.listing_id,s.initial_score,s.discount_pct,s.comp_count,s.latest_comp_date,s.verified_live,s.source_url_kind,s.neighborhood_id,s.renewal_matches,s.address,s.price,s.area_sqm,s.rooms,s.screening_decision,
 CASE WHEN s.initial_score IS NOT NULL THEN greatest(0,least(100,round(s.discount_pct*4)))::int END price_attractiveness,
 (CASE WHEN s.source_url_kind='item' THEN 15 ELSE 0 END+
 CASE WHEN s.verified_live THEN 25 ELSE 0 END+
 CASE WHEN s.neighborhood_id IS NOT NULL THEN 10 ELSE 0 END+
 CASE WHEN s.address ~ '[0-9]' THEN 10 ELSE 0 END+
 CASE WHEN s.price>0 AND s.area_sqm>0 AND s.rooms>0 THEN 10 ELSE 0 END+
 least(15,s.comp_count*3)+
 CASE WHEN s.latest_comp_date>=current_date-90 THEN 15 WHEN s.latest_comp_date>=current_date-180 THEN 7 ELSE 0 END)::int evidence_score
 FROM edge_listing_screening_v1 s
)
SELECT market,listing_id,price_attractiveness,evidence_score,
 CASE WHEN evidence_score>=85 AND verified_live THEN 'strong' WHEN evidence_score>=60 THEN 'partial' ELSE 'limited' END evidence_grade,
 CASE WHEN market='rent' THEN 'rental_context'
 WHEN source_url_kind<>'item' THEN 'recover_source'
 WHEN NOT verified_live AND screening_decision='review_priority_unverified' THEN 'verify_listing'
 WHEN neighborhood_id IS NULL THEN 'resolve_location'
 WHEN comp_count<5 OR initial_score IS NULL THEN 'complete_comparables'
 WHEN NOT verified_live THEN 'verify_listing'
 WHEN latest_comp_date IS NULL OR latest_comp_date<current_date-90 THEN 'refresh_sales'
 WHEN address IS NULL OR address !~ '[0-9]' THEN 'verify_address'
 ELSE 'research_financials' END next_step,
 'edge-evidence-v1.0'::text assessment_version
FROM base;