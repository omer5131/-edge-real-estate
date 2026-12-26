-- External source aggregates are not canonical rent comps or verified yields.
-- Exact canonical neighborhood, integer room count, apartment type, and recent source period only.
CREATE OR REPLACE VIEW edge_candidate_external_rent_context_v1 AS
SELECT e.market,e.listing_id,e.city,e.neighborhood,e.neighborhood_id,e.address,e.price,e.rooms,e.area_sqm,
       r.id AS evidence_id,r.source_url,r.retrieved_at,r.facts->>'period' AS reference_month,
       (r.facts->>'source_reported_listing_count')::int AS source_neighborhood_sample_count,
       x.asking_rent_nis,
       CASE WHEN x.asking_rent_nis IS NOT NULL AND e.price>0 THEN round(1200*x.asking_rent_nis/e.price,2) END AS illustrative_gross_yield_pct,
       'external_neighborhood_asking_context_not_verified_rent'::text AS evidence_status
FROM edge_shared_listing_enrichment_v1 e
JOIN LATERAL (
 SELECT g.* FROM edge_shared_geo_evidence g
 WHERE g.city_id=e.city_id AND g.geo_level='neighborhood' AND g.geo_key=e.neighborhood_id::text
 AND g.task_key='rent_context' AND g.facts->>'source_type'='external_asking_rent_aggregate'
 AND g.facts->>'period' ~ '^[0-9]{4}-[0-9]{2}$'
 AND g.retrieved_at>=now()-interval '30 days'
 AND g.facts->>'period'>=to_char(now()-interval '1 month','YYYY-MM')
 ORDER BY g.facts->>'period' DESC,g.retrieved_at DESC,g.id DESC LIMIT 1
) r ON true
CROSS JOIN LATERAL (SELECT CASE WHEN e.rooms IN (2,3,4) AND e.property_type='דירה'
 AND (r.facts->'room_medians_nis'->>e.rooms::int::text) ~ '^[0-9]+$'
 THEN (r.facts->'room_medians_nis'->>e.rooms::int::text)::numeric END AS asking_rent_nis) x
WHERE e.market='sale';
