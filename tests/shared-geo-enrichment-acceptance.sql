-- All enabled staged records resolve to precisely one enrichment row.
SELECT r.market,r.listing_id,count(l.listing_id) AS result_rows FROM yad2_source_records r
JOIN yad2_crawl_scopes s ON s.id=r.scope_id AND s.enabled
LEFT JOIN edge_shared_listing_enrichment_v1 l ON l.market=r.market AND l.listing_id=r.listing_id
GROUP BY 1,2 HAVING count(l.listing_id)<>1;
-- No price gap from non-matched, insufficient cohorts; no asking rent estimate from insufficient cohorts.
SELECT market,listing_id FROM edge_shared_listing_enrichment_v1
WHERE (indicative_historical_gap_pct IS NOT NULL AND (sales_cohort IS DISTINCT FROM cohort_key OR sales_sample_count<5))
OR (indicative_observed_asking_rent IS NOT NULL AND (rent_cohort IS DISTINCT FROM cohort_key OR asking_ad_count<5));
-- Shared work must be keyed once per city/geography/task.
SELECT city_id,geo_level,geo_key,task_key,count(*) FROM edge_shared_geo_research_queue_v1 GROUP BY 1,2,3,4 HAVING count(*)>1;
-- Coverage report by configured scope.
SELECT scope_id,market,count(*) AS rows,count(*) FILTER(WHERE city_id IS NOT NULL) AS city_linked,
count(*) FILTER(WHERE neighborhood_id IS NOT NULL OR unmapped_source_neighborhood_key IS NOT NULL) AS neighborhood_context_key,
count(*) FILTER(WHERE cardinality(missing_layers)>0) AS gaps_identified
FROM edge_shared_listing_enrichment_v1 GROUP BY 1,2 ORDER BY 1,2;
