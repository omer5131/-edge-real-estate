-- Additive view replacement: existing discovery/verified pools and readiness gates remain unchanged.
-- Only recent, detail-verified, processed agent-browser rows matching the observed price join discovery_asking.
CREATE OR REPLACE VIEW public.edge_candidate_rent_context_v1 AS
 WITH inventory AS MATERIALIZED (
         SELECT edge_listing_screening_v1.market,
            edge_listing_screening_v1.listing_id,
            edge_listing_screening_v1.neighborhood_id,
            edge_listing_screening_v1.area_sqm,
            edge_listing_screening_v1.rooms,
            edge_listing_screening_v1.price,
            edge_listing_screening_v1.url,
            edge_listing_screening_v1.source_url_kind,
            edge_listing_screening_v1.verified_live,
            edge_listing_screening_v1.inventory_state,
            edge_listing_screening_v1.property_fields ->> 'property_type'::text AS property_type,
            edge_listing_screening_v1.collected_at,
            edge_listing_screening_v1.source_observed_at
           FROM edge_listing_screening_v1
        ), matched AS (
         SELECT s_1.listing_id,
            r.listing_id AS rent_id,
            r.price,
            r.area_sqm,
            r.rooms,
            r.url,
            r.collected_at,
            r.source_observed_at,
            r.verified_live,
                CASE
                    WHEN r.verified_live THEN 'verified_asking'::text
                    ELSE 'discovery_asking'::text
                END AS pool,
            row_number() OVER (PARTITION BY s_1.listing_id, r.verified_live ORDER BY (abs(r.area_sqm - s_1.area_sqm) / NULLIF(s_1.area_sqm, 0::numeric) + abs(r.rooms - s_1.rooms)), r.listing_id) AS rn
           FROM inventory s_1
             JOIN inventory r ON r.neighborhood_id = s_1.neighborhood_id AND r.market = 'rent'::text AND r.area_sqm >= (s_1.area_sqm * 0.8) AND r.area_sqm <= (s_1.area_sqm * 1.2) AND abs(r.rooms - s_1.rooms) <= 0.5
          WHERE s_1.market = 'sale'::text AND (s_1.property_type = ANY (ARRAY['דירה'::text, 'apartment'::text])) AND (r.property_type = ANY (ARRAY['דירה'::text, 'apartment'::text])) AND s_1.area_sqm > 0::numeric AND r.price >= 500::numeric AND r.price <= 50000::numeric AND r.source_url_kind = 'item'::text AND (r.verified_live OR r.inventory_state = 'discovery'::text OR (r.inventory_state = 'processed'::text AND EXISTS (SELECT 1 FROM yad2_source_records sr WHERE sr.market='rent' AND sr.listing_id=r.listing_id AND sr.state='processed' AND sr.provider='agent-browser' AND sr.context->>'detail_verified'='true' AND COALESCE(sr.context->>'verification_pending','false')='false' AND sr.collected_at BETWEEN now()-interval '30 days' AND now() AND CASE WHEN sr.payload->>'price' ~ '^[0-9]+(\.[0-9]+)?)))
        ), samples AS (
         SELECT matched.listing_id,
            matched.pool,
            count(*)::integer AS sample_count,
            max(matched.collected_at) AS latest_retrieval,
            max(matched.source_observed_at) AS latest_observation,
                CASE
                    WHEN count(*) >= 5 THEN round(percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (matched.price::double precision))::numeric)
                    ELSE NULL::numeric
                END AS median_rent,
            jsonb_agg(jsonb_build_object('id', matched.rent_id, 'price', matched.price, 'area_sqm', matched.area_sqm, 'rooms', matched.rooms, 'url', matched.url, 'verified_live', matched.verified_live, 'collected_at', matched.collected_at) ORDER BY matched.rn) FILTER (WHERE matched.rn <= 5) AS examples
           FROM matched
          GROUP BY matched.listing_id, matched.pool
        ), choice AS (
         SELECT DISTINCT ON (samples.listing_id) samples.listing_id,
            samples.pool,
            samples.sample_count,
            samples.latest_retrieval,
            samples.latest_observation,
            samples.median_rent,
            samples.examples
           FROM samples
          ORDER BY samples.listing_id, (samples.sample_count >= 5) DESC, (samples.pool = 'verified_asking'::text) DESC, samples.sample_count DESC, samples.pool
        )
 SELECT 'sale'::text AS market,
    s.listing_id,
    COALESCE(c.sample_count, 0) AS rent_sample_count,
    c.pool AS rent_pool,
    c.median_rent,
    c.latest_retrieval,
    c.latest_observation,
    c.examples,
        CASE
            WHEN c.median_rent IS NOT NULL AND s.price > 0::numeric THEN round(1200::numeric * c.median_rent / s.price, 2)
            ELSE NULL::numeric
        END AS illustrative_gross_yield_pct
   FROM inventory s
     LEFT JOIN choice c USING (listing_id)
  WHERE s.market = 'sale'::text THEN (sr.payload->>'price')::numeric END=r.price)))
        ), samples AS (
         SELECT matched.listing_id,
            matched.pool,
            count(*)::integer AS sample_count,
            max(matched.collected_at) AS latest_retrieval,
            max(matched.source_observed_at) AS latest_observation,
                CASE
                    WHEN count(*) >= 5 THEN round(percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (matched.price::double precision))::numeric)
                    ELSE NULL::numeric
                END AS median_rent,
            jsonb_agg(jsonb_build_object('id', matched.rent_id, 'price', matched.price, 'area_sqm', matched.area_sqm, 'rooms', matched.rooms, 'url', matched.url, 'verified_live', matched.verified_live, 'collected_at', matched.collected_at) ORDER BY matched.rn) FILTER (WHERE matched.rn <= 5) AS examples
           FROM matched
          GROUP BY matched.listing_id, matched.pool
        ), choice AS (
         SELECT DISTINCT ON (samples.listing_id) samples.listing_id,
            samples.pool,
            samples.sample_count,
            samples.latest_retrieval,
            samples.latest_observation,
            samples.median_rent,
            samples.examples
           FROM samples
          ORDER BY samples.listing_id, (samples.sample_count >= 5) DESC, (samples.pool = 'verified_asking'::text) DESC, samples.sample_count DESC, samples.pool
        )
 SELECT 'sale'::text AS market,
    s.listing_id,
    COALESCE(c.sample_count, 0) AS rent_sample_count,
    c.pool AS rent_pool,
    c.median_rent,
    c.latest_retrieval,
    c.latest_observation,
    c.examples,
        CASE
            WHEN c.median_rent IS NOT NULL AND s.price > 0::numeric THEN round(1200::numeric * c.median_rent / s.price, 2)
            ELSE NULL::numeric
        END AS illustrative_gross_yield_pct
   FROM inventory s
     LEFT JOIN choice c USING (listing_id)
  WHERE s.market = 'sale'::text;
