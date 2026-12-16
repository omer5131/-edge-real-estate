-- Run after db/112_market_evidence_reassessment.sql. Read-only invariants, zero violations expected.
SELECT 'area_conflict_has_score' AS check_name,count(*) AS violations FROM edge_listing_screening_v1
 WHERE 'area_definition_conflict'=ANY(quality_flags) AND (initial_score IS NOT NULL OR indicative_value IS NOT NULL OR discount_pct IS NOT NULL)
UNION ALL
SELECT 'small_sample_has_value',count(*) FROM edge_candidate_market_evidence_v1 h CROSS JOIN LATERAL jsonb_array_elements(h.cohorts) b
 WHERE (b->>'sample_count')::int<5 AND b->>'low_value' IS NOT NULL
UNION ALL
SELECT 'cross_listing_promoted',count(*) FROM edge_candidate_market_evidence_v1 WHERE area_basis IN ('cross_listing_scenario','conflicting_measurements') AND research_signal
UNION ALL
SELECT 'partial_rights_full_comparison',count(*) FROM edge_candidate_parcel_sales_v1 WHERE ownership_fraction IS DISTINCT FROM 1 AND full_ownership_context
UNION ALL
SELECT 'duplicate_parcel_transaction',count(*) FROM (SELECT market,listing_id,gush,helka,source_key FROM edge_candidate_parcel_sales_v1 GROUP BY 1,2,3,4,5 HAVING count(*)>1)d
UNION ALL
SELECT 'secondary_parcel_labeled_official',count(*) FROM edge_candidate_parcel_links_v1 l JOIN edge_research_evidence e ON e.id=l.evidence_id WHERE l.grade='official_exact' AND e.source_kind NOT IN ('official_planning','official_transactions');
