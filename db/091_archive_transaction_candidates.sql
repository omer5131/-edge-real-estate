CREATE OR REPLACE VIEW edge_archive_transaction_candidates_v1 AS
WITH parcel_keys AS (
 SELECT p.city_id,p.gush,p.helka,(array_agg(DISTINCT m.neighborhood_id))[1] neighborhood_id
 FROM parcels p JOIN neighborhood_parcel_map m ON m.parcel_id=p.id AND m.mapping_confidence>=.9
 JOIN neighborhoods n ON n.id=m.neighborhood_id AND n.city_id=p.city_id
 GROUP BY p.city_id,p.gush,p.helka HAVING count(DISTINCT m.neighborhood_id)=1
), raw AS (
 SELECT DISTINCT ON (a._edge_source_key) a._edge_source_key AS source_key,a._edge_hash,a._edge_loaded_at,a._edge_seen_at,
 c.id city_id,a.settlement_code,a.deal_date date_text,a.deal_nature,a.sub_chelka,a.year_built,
 CASE WHEN a.gush ~ '^[0-9]{1,9}$' THEN a.gush::int END gush,
 CASE WHEN a.chelka ~ '^[0-9]{1,9}$' THEN a.chelka::int END helka,
 CASE WHEN a.asset_area ~ '^[0-9]{1,7}(\.[0-9]{1,4})?$' THEN a.asset_area::numeric END area_sqm,
 CASE WHEN a.deal_amount ~ '^[0-9]{1,12}(\.[0-9]{1,4})?$' THEN a.deal_amount::numeric END amount_nis,
 CASE WHEN a.room_num ~ '^[0-9]{1,2}(\.[0-9]{1,2})?$' THEN a.room_num::numeric END rooms,
 CASE WHEN a.portion ~ '^[0-9]{1,2}(\.[0-9]{1,8})?$' THEN a.portion::numeric END ownership_fraction,
 a._edge_payload AS source_payload
 FROM over_fd06f5ae8a4f4120b2758a514ad23499 a JOIN cities c ON c.settlement_code=a.settlement_code
 WHERE a.settlement_code IN ('4000','7400','7900') AND a._edge_source_key IS NOT NULL
 ORDER BY a._edge_source_key,a._edge_seen_at DESC NULLS LAST,a._edge_loaded_at DESC,a._edge_hash
), normalized AS (
 SELECT r.*,CASE WHEN date_text ~ '^(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])/(202[2-9])$'
 THEN CASE WHEN to_char((make_date(right(date_text,4)::int,substring(date_text,4,2)::int,1)+(left(date_text,2)::int-1)),'DD/MM/YYYY')=date_text THEN (make_date(right(date_text,4)::int,substring(date_text,4,2)::int,1)+(left(date_text,2)::int-1)) END END deal_date
 FROM raw r
)
SELECT r.*,p.neighborhood_id,amount_nis/nullif(area_sqm,0) price_sqm,
 CASE WHEN deal_date IS NULL OR deal_date>current_date THEN 'invalid_date'
 WHEN deal_nature IS DISTINCT FROM 'דירה בבית קומות' THEN 'other_property_type'
 WHEN ownership_fraction IS DISTINCT FROM 1 THEN 'partial_or_unknown_ownership'
 WHEN area_sqm IS NULL OR area_sqm NOT BETWEEN 15 AND 500 OR rooms IS NULL OR rooms NOT BETWEEN 1 AND 10 OR amount_nis IS NULL OR amount_nis/nullif(area_sqm,0) NOT BETWEEN 3000 AND 100000 THEN 'invalid_comparison_fields'
 WHEN p.neighborhood_id IS NULL THEN 'unmapped_or_ambiguous_parcel'
 ELSE 'comparison_candidate' END AS quality_state
FROM normalized r LEFT JOIN parcel_keys p ON p.city_id=r.city_id AND p.gush=r.gush AND p.helka=r.helka;
