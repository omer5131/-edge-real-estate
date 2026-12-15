-- Exact spelling variants only; never merge distinct neighborhoods or infer boundaries.
INSERT INTO neighborhood_aliases(neighborhood_id,source_id,alias,normalized_alias,language,alias_type,confidence,is_primary,metadata)
SELECT n.id,'edge',v.alias,regexp_replace(v.alias,'[[:space:][:punct:]]','','g'),'he','orthographic_variant',1,false,
 jsonb_build_object('method','explicit_kiryat_spelling_variant','canonical',n.name_he,'version','edge-geo-v1')
FROM (VALUES ('kiryat-eliezer-haifa','קרית אליעזר'),('kiryat-sprinzak-haifa','קרית שפרינצק'),('kiryat-nordau-netanya','קרית נורדאו'),('kiryat-hasharon-netanya','קריית השרון')) v(slug,alias)
JOIN neighborhoods n ON n.slug=v.slug
WHERE NOT EXISTS(
 SELECT 1 FROM neighborhood_aliases a JOIN neighborhoods other ON other.id=a.neighborhood_id
 WHERE other.city_id=n.city_id AND other.id<>n.id AND a.normalized_alias=regexp_replace(v.alias,'[[:space:][:punct:]]','','g'))
ON CONFLICT(neighborhood_id,source_id,normalized_alias,alias_type) DO NOTHING;

CREATE OR REPLACE VIEW edge_candidate_renewal_context_v1 AS
WITH subjects AS MATERIALIZED (
 SELECT s.market,s.listing_id,s.city,s.neighborhood_id,s.address,
 regexp_replace(trim(s.address),'\s+',' ','g') normalized_address,
 trim(regexp_replace(regexp_replace(trim(s.address),'\s+',' ','g'),'\s+[0-9]+[א-ת]?$','')) street
 FROM edge_listing_screening_v1 s WHERE s.market='sale'
), address_matches AS (
 SELECT s.market,s.listing_id,p.id project_id,p.project_name,p.plan_number,p.stage,p.status,p.developer,p.existing_units,p.planned_units,p.permits_count,p.in_execution,
 p.source_url project_source_url,a.source_url evidence_url,a.checked_at,p.observed_at,a.street_name,a.house_number,
 CASE WHEN s.normalized_address=trim(a.street_name)||' '||trim(a.house_number)
 THEN CASE WHEN a.membership='verified' AND a.source_url ~ '^https?://' THEN 'exact_address_record_verified' ELSE 'exact_address_unverified' END
 ELSE 'street_context_only' END relation
 FROM subjects s JOIN cities c ON c.name_he=s.city JOIN renewal_projects p ON p.city_id=c.id
 JOIN renewal_project_addresses a ON a.project_id=p.id
 WHERE s.street IS NOT NULL AND s.street<>'' AND s.street=trim(a.street_name)
), area_matches AS (
 SELECT s.market,s.listing_id,p.id project_id,p.project_name,p.plan_number,p.stage,p.status,p.developer,p.existing_units,p.planned_units,p.permits_count,p.in_execution,
 p.source_url project_source_url,NULL::text evidence_url,NULL::timestamptz checked_at,p.observed_at,NULL::text street_name,NULL::text house_number,'neighborhood_context_only'::text relation
 FROM subjects s JOIN renewal_projects p ON p.neighborhood_id=s.neighborhood_id
 WHERE NOT EXISTS(SELECT 1 FROM address_matches a WHERE a.market=s.market AND a.listing_id=s.listing_id AND a.project_id=p.id)
), combined AS (SELECT * FROM address_matches UNION ALL SELECT * FROM area_matches)
SELECT DISTINCT ON(market,listing_id,project_id) * FROM combined
ORDER BY market,listing_id,project_id,
 CASE relation WHEN 'exact_address_record_verified' THEN 1 WHEN 'exact_address_unverified' THEN 2 WHEN 'street_context_only' THEN 3 ELSE 4 END,checked_at DESC NULLS LAST,house_number;

CREATE OR REPLACE VIEW edge_candidate_geography_quality_v1 AS
SELECT s.market,s.listing_id,s.city,s.neighborhood,s.neighborhood_id,s.address,
 CASE WHEN s.neighborhood_id IS NOT NULL THEN 'unique_neighborhood_name_or_alias' WHEN s.city IS NULL THEN 'city_missing' WHEN s.neighborhood IS NULL OR trim(s.neighborhood)='' THEN 'neighborhood_missing' ELSE 'unresolved_neighborhood_name' END neighborhood_status,
 CASE WHEN s.address IS NULL OR trim(s.address)='' THEN 'address_missing' WHEN s.address ~ '\s+[0-9]+[א-ת]?$' THEN 'house_number_present_unverified' ELSE 'street_only_or_unparsed' END address_status,
 n.geom IS NOT NULL AS neighborhood_geometry_present,
 n.geometry_source,n.geometry_confidence,
 (SELECT count(*)::int FROM edge_candidate_renewal_context_v1 r WHERE r.market=s.market AND r.listing_id=s.listing_id AND r.relation='exact_address_record_verified') exact_renewal_address_records
FROM edge_listing_screening_v1 s LEFT JOIN neighborhoods n ON n.id=s.neighborhood_id;
