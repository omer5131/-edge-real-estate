-- Research priority is not an investment score. Unverified source prices are never live offers.
CREATE OR REPLACE VIEW edge_focused_research_v1 AS
WITH base AS MATERIALIZED (
 SELECT s.market,s.listing_id,s.city,s.neighborhood,s.address,s.url,s.price,s.area_sqm,s.rooms,s.floor,
 s.verified_live,s.source_url_kind,s.comp_count,s.latest_comp_date,s.indicative_value,s.discount_pct,s.renewal_matches,
 s.collected_at,s.screening_decision,w.review_state,n.is_focus,
 (s.address ~ '\s[0-9]+[א-ת]?$') IS TRUE house_number_present
 FROM edge_listing_screening_v1 s
 LEFT JOIN neighborhoods n ON n.id=s.neighborhood_id
 LEFT JOIN edge_candidate_workbench w USING(market,listing_id)
 WHERE s.market='sale' AND w.review_state IS DISTINCT FROM 'rejected'
), eligible AS (
 SELECT b.*,
 CASE WHEN review_state IN ('watching','researching') THEN 1
 WHEN renewal_matches>0 THEN 2
 WHEN is_focus AND house_number_present AND source_url_kind='item' AND screening_decision IN ('review_priority_unverified','review_priority_verified') THEN 3
 WHEN is_focus AND house_number_present AND source_url_kind='item' AND comp_count>=5 AND price>0 AND area_sqm>0 AND rooms>0 THEN 4
 ELSE 5 END research_tier
 FROM base b WHERE review_state IN ('watching','researching') OR renewal_matches>0 OR
 (is_focus AND house_number_present AND source_url_kind='item' AND comp_count>=5 AND price>0 AND area_sqm>0 AND rooms>0)
)
SELECT e.*,
 CASE research_tier WHEN 1 THEN 'saved' WHEN 2 THEN 'official_address' WHEN 3 THEN 'historical_price_gap' ELSE 'address_and_comparables' END research_reason,
 CASE WHEN NOT verified_live THEN 'verify_listing' WHEN NOT house_number_present THEN 'resolve_address' WHEN renewal_matches=0 THEN 'check_renewal_address' WHEN latest_comp_date IS NULL OR latest_comp_date<current_date-90 THEN 'refresh_sales' ELSE 'financial_legal_review' END research_next_step
FROM eligible e;
