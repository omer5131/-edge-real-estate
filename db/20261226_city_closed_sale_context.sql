-- Free historical tax archive: include valid unmapped parcels in city context, never as property comparables.
-- Deduplicate by parcel/subparcel and transaction characteristics; exclude ambiguous missing parcel identities.
CREATE OR REPLACE VIEW edge_city_closed_sale_context_v1 AS
WITH qualified AS (
 SELECT DISTINCT ON (city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms)
 city_id,settlement_code,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,price_sqm,neighborhood_id
 FROM edge_archive_transaction_candidates_v1
 WHERE quality_state IN ('comparison_candidate','unmapped_or_ambiguous_parcel')
 AND gush IS NOT NULL AND helka IS NOT NULL AND nullif(trim(sub_chelka),'') IS NOT NULL
 AND deal_date <= current_date AND deal_date >= DATE '2022-01-01'
 ORDER BY city_id,gush,helka,sub_chelka,deal_date,amount_nis,area_sqm,rooms,(neighborhood_id IS NOT NULL) DESC,source_key
)
SELECT city_id,settlement_code,date_trunc('quarter',deal_date)::date AS quarter_start,
 count(*)::integer AS transaction_count,
 count(*) FILTER (WHERE neighborhood_id IS NOT NULL)::integer AS neighborhood_mapped_count,
 count(*) FILTER (WHERE neighborhood_id IS NULL)::integer AS neighborhood_unmapped_count,
 round(percentile_cont(0.5) WITHIN GROUP (ORDER BY price_sqm)::numeric) AS median_price_sqm,
 round(percentile_cont(0.25) WITHIN GROUP (ORDER BY price_sqm)::numeric) AS p25_price_sqm,
 round(percentile_cont(0.75) WITHIN GROUP (ORDER BY price_sqm)::numeric) AS p75_price_sqm,
 min(deal_date) AS earliest_deal_date,max(deal_date) AS latest_deal_date,
 'over_tax_archive'::text AS source_id,
 'city_context_only_not_property_comparable'::text AS usage_state
FROM qualified GROUP BY city_id,settlement_code,date_trunc('quarter',deal_date)::date;
