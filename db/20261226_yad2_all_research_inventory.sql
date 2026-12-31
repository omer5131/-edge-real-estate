-- Research-only superset of the production screening model, including excluded and ready staging rows.
-- Does not update live status, dataset, original publication evidence or collection checkpoints.
-- Apply after edge_listing_screening_v1 and its dependencies.
CREATE OR REPLACE VIEW edge_yad2_all_research_inventory_v1 AS  WITH discovery AS (
         SELECT d.market,
            d.listing_id,
            d.city,
            d.neighborhood,
            d.address,
            d.price,
            d.rooms,
            d.area_sqm,
            d.floor,
            d.url,
            d.source_url_kind,
            d.acquisition_url,
            d.collected_at,
            NULL::timestamp with time zone AS source_observed_at,
            NULL::text AS published_at,
            false AS verified_live,
            CASE WHEN d.state = 'filtered' THEN 'historical_filtered' WHEN d.state = 'ready' THEN 'ready_unprocessed' ELSE 'discovery' END::text AS inventory_state,
            r.payload
           FROM edge_yad2_discovery_references_v1 d
             JOIN yad2_source_records r USING (market, listing_id)
          WHERE d.state IN ('awaiting_detail','filtered','ready') AND (d.scope_id IN ( SELECT yad2_crawl_scopes.id
                   FROM yad2_crawl_scopes
                  WHERE yad2_crawl_scopes.enabled AND (yad2_crawl_scopes.id = ANY (ARRAY['recent-haifa-sale'::text, 'recent-haifa-rent'::text, 'recent-netanya-sale'::text, 'recent-netanya-rent'::text, 'recent-petah-tikva-sale'::text, 'recent-petah-tikva-rent'::text])))) AND NOT (EXISTS ( SELECT 1
                   FROM yad2_dataset y
                  WHERE y.market = d.market AND y.listing_id = d.listing_id))
        ), processed AS (
         SELECT y.market,
            y.listing_id,
            y.city,
            y.neighborhood,
            y.address,
            y.price,
            y.rooms,
            y.area_sqm,
            y.floor,
            y.url,
                CASE
                    WHEN y.url ~ '^https://(www\.)?yad2\.co\.il/realestate/item/([a-zA-Z0-9_-]+/)?[a-zA-Z0-9_-]+/?(\?.*)?$'::text AND regexp_replace(split_part(y.url, '?'::text, 1), '^.*/([^/]+)/?$'::text, '\1'::text) = y.listing_id THEN 'item'::text
                    ELSE 'search'::text
                END AS source_url_kind,
            NULL::text AS acquisition_url,
            y.first_seen_at AS collected_at,
            v.source_observed_at,
            y.published_at,
            (y.status = 'active'::text AND v.source_observed_at >= (now() - '7 days'::interval) AND y.last_seen_at = v.source_observed_at) IS TRUE AS verified_live,
            'processed'::text AS inventory_state,
            y.data AS payload
           FROM yad2_dataset y
             LEFT JOIN LATERAL ( SELECT max(o.source_observed_at) AS source_observed_at
                   FROM edge_yad2_observations o
                  WHERE o.market = y.market AND o.listing_id = y.listing_id AND o.observation_kind = 'live_detail'::text AND (o.evidence ->> 'identity_verified'::text) = 'true'::text AND (o.evidence ->> 'active_verified'::text) = 'true'::text AND NULLIF(TRIM(BOTH FROM o.evidence ->> 'license_reference'::text), ''::text) IS NOT NULL AND o.source_observed_at <= now()) v ON true
          WHERE y.status = 'active'::text AND (y.city = ANY (ARRAY['חיפה'::text, 'נתניה'::text, 'פתח תקווה'::text]))
        ), legacy AS (
         SELECT 'sale'::text AS market,
            l.source_listing_id AS listing_id,
            c.name_he AS city,
            n.name_he AS neighborhood,
            l.canonical_address AS address,
            s.asking_price_nis AS price,
            s.rooms,
            s.area_sqm,
            s.floor::text AS floor,
            l.url,
            'search'::text AS source_url_kind,
            l.url AS acquisition_url,
            l.first_seen_at AS collected_at,
            NULL::timestamp with time zone AS source_observed_at,
            NULL::text AS published_at,
            false AS verified_live,
            'legacy'::text AS inventory_state,
            s.payload
           FROM listings l
             JOIN cities c ON c.id = l.city_id
             LEFT JOIN neighborhoods n ON n.id = l.neighborhood_id
             LEFT JOIN LATERAL ( SELECT listing_snapshots.id,
                    listing_snapshots.listing_id,
                    listing_snapshots.observed_at,
                    listing_snapshots.asking_price_nis,
                    listing_snapshots.area_sqm,
                    listing_snapshots.rooms,
                    listing_snapshots.floor,
                    listing_snapshots.broker_name,
                    listing_snapshots.payload
                   FROM listing_snapshots
                  WHERE listing_snapshots.listing_id = l.id
                  ORDER BY listing_snapshots.observed_at DESC
                 LIMIT 1) s ON true
          WHERE l.source_id = 'yad2_sale'::text AND l.status = 'active'::text AND (c.settlement_code = ANY (ARRAY['4000'::text, '7400'::text, '7900'::text])) AND NOT (EXISTS ( SELECT 1
                   FROM yad2_dataset y
                  WHERE y.market = 'sale'::text AND y.listing_id = l.source_listing_id)) AND NOT (EXISTS ( SELECT 1
                   FROM yad2_source_records r
                  WHERE r.market = 'sale'::text AND r.listing_id = l.source_listing_id))
        ), raw_ads AS MATERIALIZED (
         SELECT discovery.market,
            discovery.listing_id,
            discovery.city,
            discovery.neighborhood,
            discovery.address,
            discovery.price,
            discovery.rooms,
            discovery.area_sqm,
            discovery.floor,
            discovery.url,
            discovery.source_url_kind,
            discovery.acquisition_url,
            discovery.collected_at,
            discovery.source_observed_at,
            discovery.published_at,
            discovery.verified_live,
            discovery.inventory_state,
            discovery.payload
           FROM discovery
        UNION ALL
         SELECT processed.market,
            processed.listing_id,
            processed.city,
            processed.neighborhood,
            processed.address,
            processed.price,
            processed.rooms,
            processed.area_sqm,
            processed.floor,
            processed.url,
            processed.source_url_kind,
            processed.acquisition_url,
            processed.collected_at,
            processed.source_observed_at,
            processed.published_at,
            processed.verified_live,
            processed.inventory_state,
            processed.payload
           FROM processed
        UNION ALL
         SELECT legacy.market,
            legacy.listing_id,
            legacy.city,
            legacy.neighborhood,
            legacy.address,
            legacy.price,
            legacy.rooms,
            legacy.area_sqm,
            legacy.floor,
            legacy.url,
            legacy.source_url_kind,
            legacy.acquisition_url,
            legacy.collected_at,
            legacy.source_observed_at,
            legacy.published_at,
            legacy.verified_live,
            legacy.inventory_state,
            legacy.payload
           FROM legacy
        UNION ALL
         SELECT 'sale'::text AS text,
            m.listing_id,
            m.city,
            m.neighborhood,
            m.address,
            m.price,
            m.rooms,
            m.area_sqm,
            m.floor,
            m.url,
            'manual'::text AS text,
            m.url,
            m.created_at,
            NULL::timestamp with time zone AS timestamptz,
            NULL::text AS text,
            false,
            'manual_research'::text AS text,
            jsonb_strip_nulls(jsonb_build_object('property_type', m.property_type, 'source', 'user_entered')) AS jsonb_strip_nulls
           FROM edge_manual_research_candidates m
        ), keys AS (
         SELECT n.city_id,
            n.id,
            lower(regexp_replace(replace(replace(n.name_he, '״'::text, ''::text), '"'::text, ''::text), '[[:space:][:punct:]]'::text, ''::text, 'g'::text)) AS key
           FROM neighborhoods n
        UNION
         SELECT n.city_id,
            n.id,
            a.normalized_alias
           FROM neighborhood_aliases a
             JOIN neighborhoods n ON n.id = a.neighborhood_id
          WHERE a.confidence >= 0.9
        ), unique_keys AS (
         SELECT keys.city_id,
            keys.key,
            (array_agg(DISTINCT keys.id))[1] AS id
           FROM keys
          WHERE keys.key <> ''::text
          GROUP BY keys.city_id, keys.key
         HAVING count(DISTINCT keys.id) = 1
        ), mapped AS MATERIALIZED (
         SELECT a.market,
            a.listing_id,
            a.city,
            a.neighborhood,
            a.address,
            a.price,
            a.rooms,
            a.area_sqm,
            a.floor,
            a.url,
            a.source_url_kind,
            a.acquisition_url,
            a.collected_at,
            a.source_observed_at,
            a.published_at,
            a.verified_live,
            a.inventory_state,
                CASE
                    WHEN NULLIF(TRIM(BOTH FROM a.payload ->> 'property_type'::text), ''::text) IS NOT NULL THEN a.payload
                    ELSE COALESCE(a.payload, '{}'::jsonb) || COALESCE(( SELECT jsonb_build_object('property_type', min(f.fact_value ->> 'property_type'::text)) AS jsonb_build_object
                       FROM edge_reviewed_candidate_facts_v1 f
                      WHERE f.fact_kind = 'property_type'::text AND f.market = a.market AND f.listing_id = a.listing_id AND f.city = a.city AND f.address = a.address
                     HAVING count(DISTINCT f.fact_value ->> 'property_type'::text) = 1), '{}'::jsonb)
                END AS payload,
            c.id AS city_id,
            k.id AS neighborhood_id,
            ( SELECT count(*)::integer AS count
                   FROM renewal_project_addresses r
                     JOIN renewal_projects p ON p.id = r.project_id
                  WHERE r.membership = 'verified'::text AND p.city_id = c.id AND r.source_url ~ '^https?://'::text AND regexp_replace(TRIM(BOTH FROM a.address), '\s+'::text, ' '::text, 'g'::text) = ((TRIM(BOTH FROM r.street_name) || ' '::text) || TRIM(BOTH FROM r.house_number))) AS renewal_matches,
            ( SELECT min(r.source_url) AS min
                   FROM renewal_project_addresses r
                     JOIN renewal_projects p ON p.id = r.project_id
                  WHERE r.membership = 'verified'::text AND p.city_id = c.id AND r.source_url ~ '^https?://'::text AND regexp_replace(TRIM(BOTH FROM a.address), '\s+'::text, ' '::text, 'g'::text) = ((TRIM(BOTH FROM r.street_name) || ' '::text) || TRIM(BOTH FROM r.house_number))) AS renewal_source
           FROM raw_ads a
             LEFT JOIN cities c ON c.name_he = a.city AND (c.settlement_code = ANY (ARRAY['4000'::text, '7400'::text, '7900'::text]))
             LEFT JOIN unique_keys k ON k.city_id = c.id AND k.key = lower(regexp_replace(replace(replace(a.neighborhood, '״'::text, ''::text), '"'::text, ''::text), '[[:space:][:punct:]]'::text, ''::text, 'g'::text))
        ), canonical_comps AS MATERIALIZED (
         SELECT DISTINCT ON (comparable_transactions.neighborhood_id, (COALESCE(comparable_transactions.parcel_id::text, comparable_transactions.property_id::text, TRIM(BOTH FROM comparable_transactions.address_text), comparable_transactions.id::text)), comparable_transactions.deal_date, comparable_transactions.amount_nis, comparable_transactions.area_sqm, comparable_transactions.rooms) 'canonical'::text AS pool,
            comparable_transactions.id::text AS reference,
            comparable_transactions.source_id,
            comparable_transactions.neighborhood_id,
            comparable_transactions.deal_date,
            comparable_transactions.amount_nis,
            comparable_transactions.area_sqm,
            comparable_transactions.rooms,
            comparable_transactions.amount_nis / NULLIF(comparable_transactions.area_sqm, 0::numeric) AS pp_sqm,
            comparable_transactions.address_text AS address
           FROM comparable_transactions
          WHERE comparable_transactions.is_comparable AND comparable_transactions.ownership_fraction = 1::numeric AND comparable_transactions.nature = 'דירה בבית קומות'::text AND comparable_transactions.neighborhood_id IS NOT NULL AND comparable_transactions.deal_date >= (CURRENT_DATE - '1 year 6 mons'::interval) AND comparable_transactions.deal_date <= CURRENT_DATE AND comparable_transactions.area_sqm >= 15::numeric AND comparable_transactions.area_sqm <= 500::numeric AND comparable_transactions.rooms >= 1::numeric AND comparable_transactions.rooms <= 10::numeric AND (comparable_transactions.amount_nis / NULLIF(comparable_transactions.area_sqm, 0::numeric)) >= 3000::numeric AND (comparable_transactions.amount_nis / NULLIF(comparable_transactions.area_sqm, 0::numeric)) <= 100000::numeric
          ORDER BY comparable_transactions.neighborhood_id, (COALESCE(comparable_transactions.parcel_id::text, comparable_transactions.property_id::text, TRIM(BOTH FROM comparable_transactions.address_text), comparable_transactions.id::text)), comparable_transactions.deal_date, comparable_transactions.amount_nis, comparable_transactions.area_sqm, comparable_transactions.rooms, comparable_transactions.id
        ), archive_comps AS MATERIALIZED (
         SELECT DISTINCT ON (edge_archive_comparables_cache_v1.city_id, edge_archive_comparables_cache_v1.gush, edge_archive_comparables_cache_v1.helka, edge_archive_comparables_cache_v1.sub_chelka, edge_archive_comparables_cache_v1.deal_date, edge_archive_comparables_cache_v1.amount_nis, edge_archive_comparables_cache_v1.area_sqm, edge_archive_comparables_cache_v1.rooms) 'archive'::text AS pool,
            edge_archive_comparables_cache_v1.source_key AS reference,
            'over_tax_archive'::text AS source_id,
            edge_archive_comparables_cache_v1.neighborhood_id,
            edge_archive_comparables_cache_v1.deal_date,
            edge_archive_comparables_cache_v1.amount_nis,
            edge_archive_comparables_cache_v1.area_sqm,
            edge_archive_comparables_cache_v1.rooms,
            edge_archive_comparables_cache_v1.price_sqm AS pp_sqm,
            NULL::text AS address
           FROM edge_archive_comparables_cache_v1
          WHERE edge_archive_comparables_cache_v1.quality_state = 'comparison_candidate'::text AND edge_archive_comparables_cache_v1.deal_date >= (CURRENT_DATE - '1 year 6 mons'::interval) AND edge_archive_comparables_cache_v1.deal_date <= CURRENT_DATE
          ORDER BY edge_archive_comparables_cache_v1.city_id, edge_archive_comparables_cache_v1.gush, edge_archive_comparables_cache_v1.helka, edge_archive_comparables_cache_v1.sub_chelka, edge_archive_comparables_cache_v1.deal_date, edge_archive_comparables_cache_v1.amount_nis, edge_archive_comparables_cache_v1.area_sqm, edge_archive_comparables_cache_v1.rooms, edge_archive_comparables_cache_v1.source_key
        ), matched AS (
         SELECT a.market,
            a.listing_id,
            c.pool,
            c.reference,
            c.source_id,
            c.neighborhood_id,
            c.deal_date,
            c.amount_nis,
            c.area_sqm,
            c.rooms,
            c.pp_sqm,
            c.address,
            row_number() OVER (PARTITION BY a.market, a.listing_id, c.pool ORDER BY (abs(c.area_sqm - a.area_sqm) / a.area_sqm + abs(c.rooms - a.rooms) / 2::numeric), c.deal_date DESC, c.reference) AS rn
           FROM mapped a
             JOIN ( SELECT canonical_comps.pool,
                    canonical_comps.reference,
                    canonical_comps.source_id,
                    canonical_comps.neighborhood_id,
                    canonical_comps.deal_date,
                    canonical_comps.amount_nis,
                    canonical_comps.area_sqm,
                    canonical_comps.rooms,
                    canonical_comps.pp_sqm,
                    canonical_comps.address
                   FROM canonical_comps
                UNION ALL
                 SELECT archive_comps.pool,
                    archive_comps.reference,
                    archive_comps.source_id,
                    archive_comps.neighborhood_id,
                    archive_comps.deal_date,
                    archive_comps.amount_nis,
                    archive_comps.area_sqm,
                    archive_comps.rooms,
                    archive_comps.pp_sqm,
                    archive_comps.address
                   FROM archive_comps) c ON c.neighborhood_id = a.neighborhood_id AND c.area_sqm >= (a.area_sqm * 0.8) AND c.area_sqm <= (a.area_sqm * 1.2) AND abs(c.rooms - a.rooms) <= 0.5
          WHERE a.area_sqm >= 15::numeric AND a.area_sqm <= 500::numeric AND a.rooms >= 1::numeric AND a.rooms <= 10::numeric AND ((a.payload ->> 'property_type'::text) = ANY (ARRAY['דירה'::text, 'apartment'::text]))
        ), samples AS (
         SELECT matched.market,
            matched.listing_id,
            matched.pool,
            count(*)::integer AS comp_count,
            max(matched.deal_date) AS latest_comp_date,
            percentile_cont(0.5::double precision) WITHIN GROUP (ORDER BY (matched.pp_sqm::double precision))::numeric AS median_pp_sqm,
            jsonb_agg(jsonb_build_object('reference', matched.reference, 'source_id', matched.source_id, 'date', matched.deal_date, 'price', matched.amount_nis, 'sqm', matched.area_sqm, 'rooms', matched.rooms, 'price_sqm', round(matched.pp_sqm), 'address', matched.address) ORDER BY matched.rn) FILTER (WHERE matched.rn <= 5) AS comparable_examples
           FROM matched
          GROUP BY matched.market, matched.listing_id, matched.pool
        ), chosen AS (
         SELECT DISTINCT ON (samples.market, samples.listing_id) samples.market,
            samples.listing_id,
            samples.pool,
            samples.comp_count,
            samples.latest_comp_date,
            samples.median_pp_sqm,
            samples.comparable_examples
           FROM samples
          ORDER BY samples.market, samples.listing_id, (samples.comp_count >= 5 AND samples.latest_comp_date >= (CURRENT_DATE - 180)) DESC, samples.comp_count DESC, samples.latest_comp_date DESC, samples.pool
        ), metrics AS (
         SELECT a.market,
            a.listing_id,
            a.city,
            a.neighborhood,
            a.address,
            a.price,
            a.rooms,
            a.area_sqm,
            a.floor,
            a.url,
            a.source_url_kind,
            a.acquisition_url,
            a.collected_at,
            a.source_observed_at,
            a.published_at,
            a.verified_live,
            a.inventory_state,
                CASE
                    WHEN NULLIF(TRIM(BOTH FROM a.payload ->> 'property_type'::text), ''::text) IS NOT NULL THEN a.payload
                    ELSE COALESCE(a.payload, '{}'::jsonb) || COALESCE(( SELECT jsonb_build_object('property_type', min(f.fact_value ->> 'property_type'::text)) AS jsonb_build_object
                       FROM edge_reviewed_candidate_facts_v1 f
                      WHERE f.fact_kind = 'property_type'::text AND f.market = a.market AND f.listing_id = a.listing_id AND f.city = a.city AND f.address = a.address
                     HAVING count(DISTINCT f.fact_value ->> 'property_type'::text) = 1), '{}'::jsonb)
                END AS payload,
            a.city_id,
            a.neighborhood_id,
            a.renewal_matches,
            a.renewal_source,
            COALESCE(s.comp_count, 0) AS comp_count,
            s.pool AS comparison_pool,
            s.latest_comp_date,
            s.median_pp_sqm,
            s.comparable_examples,
                CASE
                    WHEN s.comp_count >= 5 AND s.latest_comp_date >= (CURRENT_DATE - 180) THEN round(a.area_sqm * s.median_pp_sqm)
                    ELSE NULL::numeric
                END AS indicative_value,
                CASE
                    WHEN a.market = 'sale'::text AND a.price > 0::numeric AND s.comp_count >= 5 AND s.latest_comp_date >= (CURRENT_DATE - 180) THEN round(100::numeric * (1::numeric - a.price / NULLIF(a.area_sqm * s.median_pp_sqm, 0::numeric)), 1)
                    ELSE NULL::numeric
                END AS discount_pct,
                CASE
                    WHEN a.market = 'rent'::text AND a.price > 0::numeric AND s.comp_count >= 5 AND s.latest_comp_date >= (CURRENT_DATE - 180) THEN round(1200::numeric * a.price / NULLIF(a.area_sqm * s.median_pp_sqm, 0::numeric), 2)
                    ELSE NULL::numeric
                END AS illustrative_gross_yield_pct,
            (a.price > 0::numeric)::integer + (a.area_sqm > 0::numeric)::integer + (a.rooms > 0::numeric)::integer + (NULLIF(TRIM(BOTH FROM a.address), ''::text) IS NOT NULL)::integer + (a.neighborhood_id IS NOT NULL)::integer + (a.source_url_kind = 'item'::text)::integer AS completeness_unsafe
           FROM mapped a
             LEFT JOIN chosen s USING (market, listing_id)
        ), scored AS (
         SELECT m.market,
            m.listing_id,
            m.city,
            m.neighborhood,
            m.address,
            m.price,
            m.rooms,
            m.area_sqm,
            m.floor,
            m.url,
            m.source_url_kind,
            m.acquisition_url,
            m.collected_at,
            m.source_observed_at,
            m.published_at,
            m.verified_live,
            m.inventory_state,
            m.payload,
            m.city_id,
            m.neighborhood_id,
            m.renewal_matches,
            m.renewal_source,
            m.comp_count,
            m.comparison_pool,
            m.latest_comp_date,
            m.median_pp_sqm,
            m.comparable_examples,
            m.indicative_value,
            m.discount_pct,
            m.illustrative_gross_yield_pct,
            m.completeness_unsafe,
            (m.market = 'sale'::text AND (
                CASE
                    WHEN COALESCE(m.payload ->> 'built_area_sqm'::text, ''::text) ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$'::text THEN abs(((m.payload ->> 'built_area_sqm'::text)::numeric) - m.area_sqm) >= GREATEST(3::numeric, m.area_sqm * 0.05)
                    ELSE false
                END OR (EXISTS ( SELECT 1
                   FROM edge_reviewed_research_measurements_v1 f
                  WHERE f.market = m.market AND f.listing_id = m.listing_id AND f.city = m.city AND f.address = m.address AND f.reported_total_sqm = m.area_sqm AND f.price = m.price AND f.rooms = m.rooms AND NOT f.floor IS DISTINCT FROM m.floor AND abs(f.built_sqm - m.area_sqm) >= GREATEST(3::numeric, m.area_sqm * 0.05))))) IS TRUE AS area_inconsistent,
                CASE
                    WHEN m.market = 'sale'::text AND m.discount_pct IS NOT NULL AND m.source_url_kind = 'item'::text AND NULLIF(TRIM(BOTH FROM m.address), ''::text) IS NOT NULL AND m.price >= 100000::numeric AND m.price <= 50000000::numeric THEN GREATEST(0::numeric, LEAST(50::numeric, round((m.discount_pct + 5::numeric) * 2::numeric)))::integer
                    ELSE NULL::integer
                END AS price_points,
            LEAST(20, m.comp_count * 2) AS sample_points,
            round((15 * ((m.price > 0::numeric) IS TRUE)::integer)::numeric / 6.0 + (15 * ((m.area_sqm > 0::numeric) IS TRUE)::integer)::numeric / 6.0 + (15 * ((m.rooms > 0::numeric) IS TRUE)::integer)::numeric / 6.0 + (15 * (NULLIF(TRIM(BOTH FROM m.address), ''::text) IS NOT NULL)::integer)::numeric / 6.0 + (15 * (m.neighborhood_id IS NOT NULL)::integer)::numeric / 6.0 + (15 * (m.source_url_kind = 'item'::text)::integer)::numeric / 6.0)::integer AS completeness_points,
                CASE
                    WHEN m.verified_live THEN 10
                    ELSE 0
                END AS verification_points,
                CASE
                    WHEN m.renewal_matches > 0 THEN 5
                    ELSE 0
                END AS renewal_points
           FROM metrics m
        )
 SELECT market,
    listing_id,
    city,
    neighborhood,
    address,
    price,
    rooms,
    area_sqm,
    floor,
    url,
    source_url_kind,
    acquisition_url,
    collected_at,
    source_observed_at,
    published_at,
    verified_live,
    inventory_state,
    neighborhood_id,
        CASE
            WHEN area_sqm > 0::numeric THEN round(price / area_sqm)
            ELSE NULL::numeric
        END AS asking_price_sqm,
    comp_count,
    comparison_pool,
    latest_comp_date,
    round(median_pp_sqm) AS median_pp_sqm,
        CASE
            WHEN area_inconsistent THEN NULL::numeric
            ELSE indicative_value
        END AS indicative_value,
        CASE
            WHEN area_inconsistent THEN NULL::numeric
            ELSE discount_pct
        END AS discount_pct,
    illustrative_gross_yield_pct,
    comparable_examples,
    renewal_matches,
    renewal_source,
        CASE
            WHEN inventory_state NOT IN ('historical_filtered','ready_unprocessed') AND NOT area_inconsistent AND price_points IS NOT NULL THEN price_points + sample_points + completeness_points + verification_points + renewal_points
            ELSE NULL::integer
        END AS initial_score,
    jsonb_build_object('price_gap',
        CASE
            WHEN area_inconsistent THEN NULL::integer
            ELSE price_points
        END, 'matched_sample', sample_points, 'core_completeness', completeness_points, 'verified_activity', verification_points, 'address_renewal_evidence', renewal_points) AS score_breakdown,
        CASE
            WHEN inventory_state = 'historical_filtered' THEN 'historical_research_only'::text
            WHEN inventory_state = 'ready_unprocessed' THEN 'processing_pending'::text
            WHEN market = 'rent'::text THEN 'rental_context_only'::text
            WHEN area_inconsistent OR price_points IS NULL THEN 'insufficient_evidence'::text
            WHEN discount_pct >= 12::numeric AND (price_points + sample_points + completeness_points + verification_points + renewal_points) >= 55 THEN
            CASE
                WHEN verified_live THEN 'review_priority_verified'::text
                ELSE 'review_priority_unverified'::text
            END
            ELSE 'watch_or_pass'::text
        END AS screening_decision,
    array_remove(ARRAY[CASE WHEN inventory_state = 'historical_filtered' THEN 'excluded_from_active_inventory'::text ELSE NULL::text END, CASE WHEN inventory_state = 'ready_unprocessed' THEN 'pending_processing'::text ELSE NULL::text END,
        CASE
            WHEN area_inconsistent THEN 'area_definition_conflict'::text
            ELSE NULL::text
        END,
        CASE
            WHEN NOT verified_live THEN 'activity_unverified'::text
            ELSE NULL::text
        END,
        CASE
            WHEN source_url_kind <> 'item'::text THEN 'direct_source_missing'::text
            ELSE NULL::text
        END,
        CASE
            WHEN COALESCE(payload ->> 'property_type'::text, ''::text) <> ALL (ARRAY['דירה'::text, 'apartment'::text]) THEN 'property_type_unmatched'::text
            ELSE NULL::text
        END,
        CASE
            WHEN city_id IS NULL THEN 'city_unverified'::text
            ELSE NULL::text
        END,
        CASE
            WHEN neighborhood_id IS NULL THEN 'neighborhood_unmapped'::text
            ELSE NULL::text
        END,
        CASE
            WHEN comp_count < 5 THEN 'insufficient_matched_sales'::text
            ELSE NULL::text
        END,
        CASE
            WHEN latest_comp_date < (CURRENT_DATE - 90) THEN 'sales_data_older_than_90d'::text
            ELSE NULL::text
        END,
        CASE
            WHEN NULLIF(TRIM(BOTH FROM address), ''::text) IS NULL THEN 'address_missing'::text
            ELSE NULL::text
        END,
        CASE
            WHEN market = 'rent'::text THEN 'not_purchase_score'::text
            ELSE NULL::text
        END,
        CASE
            WHEN published_at IS NULL THEN 'original_publication_unknown'::text
            ELSE NULL::text
        END], NULL::text) AS quality_flags,
    jsonb_strip_nulls(jsonb_build_object('property_type', payload -> 'property_type'::text, 'seller_type', payload -> 'seller_type'::text, 'condition', payload -> 'condition'::text, 'building_floors', payload -> 'building_floors'::text, 'entry_date', payload -> 'entry_date'::text, 'built_area_sqm', payload -> 'built_area_sqm'::text, 'garden_area_sqm', payload -> 'garden_area_sqm'::text, 'amenities', payload -> 'amenities'::text, 'features', payload -> 'features'::text, 'description', payload -> 'description'::text, 'latitude', payload -> 'latitude'::text, 'longitude', payload -> 'longitude'::text, 'location_accuracy', payload -> 'location_accuracy'::text, 'location_source', payload -> 'location_source'::text)) AS property_fields,
    'edge-research-inventory-v1.0'::text AS model_version,
    now() AS evaluated_at
   FROM scored;
COMMENT ON VIEW edge_yad2_all_research_inventory_v1 IS 'Research-only screening inventory. Historically filtered entries never receive opportunity scores or active verification. Keep active screening separate.';
