-- Enrichment-to-research loop: historical age cohorts, reviewed measurement conflicts, and parcel context. Apply after 111.
-- Refresh both research caches after the base archive cache; do not treat contextual signals as purchase recommendations.
CREATE TABLE IF NOT EXISTS edge_reviewed_research_measurements (
 evidence_id bigint PRIMARY KEY REFERENCES edge_research_evidence(id), market text NOT NULL CHECK(market='sale'),
 listing_id text NOT NULL, city text NOT NULL, address text NOT NULL, reported_total_sqm numeric NOT NULL,
 built_sqm numeric NOT NULL CHECK(built_sqm BETWEEN 15 AND 500), price numeric NOT NULL, rooms numeric NOT NULL,
 floor text, reviewer_note text NOT NULL CHECK(length(trim(reviewer_note))>=10), reviewed_at timestamptz NOT NULL DEFAULT now(),
 revoked_at timestamptz, CHECK(reported_total_sqm>=built_sqm AND reported_total_sqm<=500)
);

CREATE OR REPLACE VIEW edge_reviewed_research_measurements_v1 AS
 SELECT m.*,e.source_url FROM edge_reviewed_research_measurements m JOIN edge_research_evidence e
 ON e.id=m.evidence_id AND e.market=m.market AND e.listing_id=m.listing_id
 WHERE m.revoked_at IS NULL AND e.task_key='property_details' AND e.relation='address_attributes_match'
 AND e.source_kind='other_listing' AND e.facts->>'source_type'='cross_listing_area_breakdown'
 AND e.facts->>'city'=m.city AND e.facts->>'reported_address'=m.address
 AND e.facts->>'total_area_sqm'=m.reported_total_sqm::text AND e.facts->>'built_area_sqm'=m.built_sqm::text
 AND e.facts->>'asking_price_nis'=m.price::text AND e.facts->>'rooms'=m.rooms::text
 AND e.facts->>'floor' IS NOT DISTINCT FROM m.floor;

CREATE MATERIALIZED VIEW IF NOT EXISTS edge_research_market_cohort_cache_v1 AS
 SELECT DISTINCT ON (a.city_id,a.gush,a.helka,a.sub_chelka,a.deal_date,a.amount_nis,a.area_sqm,a.rooms)
 a.source_key,a.neighborhood_id,a.city_id,a.gush,a.helka,a.sub_chelka,a.deal_date,a.amount_nis,a.area_sqm,a.rooms,a.price_sqm,
 CASE WHEN t.year_built ~ '^(19[0-9]{2}|20[012][0-9])$' THEN
 CASE WHEN t.year_built::int<2000 THEN 'pre2000' WHEN t.year_built::int<2020 THEN '2000_2019'
 WHEN t.year_built::int<=extract(year from current_date) THEN '2020_plus' ELSE 'unknown' END ELSE 'unknown' END AS cohort
 FROM edge_archive_comparables_cache_v1 a
 LEFT JOIN LATERAL(SELECT year_built FROM over_fd06f5ae8a4f4120b2758a514ad23499 t WHERE t._edge_source_key=a.source_key
 ORDER BY t._edge_seen_at DESC NULLS LAST,t._edge_loaded_at DESC,t._edge_hash LIMIT 1)t ON true
 WHERE a.quality_state='comparison_candidate'
 ORDER BY a.city_id,a.gush,a.helka,a.sub_chelka,a.deal_date,a.amount_nis,a.area_sqm,a.rooms,a.source_key;

CREATE UNIQUE INDEX IF NOT EXISTS edge_research_market_cohort_key ON edge_research_market_cohort_cache_v1(source_key);

CREATE INDEX IF NOT EXISTS edge_research_market_cohort_area_date ON edge_research_market_cohort_cache_v1(neighborhood_id,deal_date DESC);

CREATE OR REPLACE VIEW edge_candidate_market_evidence_v1 AS
 WITH base AS MATERIALIZED (
 SELECT s.market,s.listing_id,s.city,s.address,s.neighborhood_id,s.price,s.area_sqm,s.rooms,s.initial_score,s.verified_live,
 CASE WHEN coalesce(s.property_fields->>'built_area_sqm','') ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$'
 THEN (s.property_fields->>'built_area_sqm')::numeric END source_built_area,
 m.built_sqm,m.conflict,m.source_url
 FROM edge_listing_screening_v1 s
 LEFT JOIN LATERAL (SELECT CASE WHEN count(DISTINCT m.built_sqm)=1 THEN min(m.built_sqm) END built_sqm,
 count(DISTINCT m.built_sqm)>1 conflict,min(m.source_url) source_url
 FROM edge_reviewed_research_measurements_v1 m WHERE m.market=s.market AND m.listing_id=s.listing_id AND m.city=s.city AND m.address=s.address
 AND m.reported_total_sqm=s.area_sqm AND m.price=s.price AND m.rooms=s.rooms AND m.floor IS NOT DISTINCT FROM s.floor)m ON true
 WHERE s.market='sale' AND s.property_fields->>'property_type' IN ('דירה','apartment') AND s.area_sqm BETWEEN 15 AND 500 AND s.rooms BETWEEN 1 AND 10
 ), subject AS MATERIALIZED (
 SELECT b.*,CASE WHEN b.source_built_area BETWEEN 15 AND b.area_sqm THEN b.source_built_area WHEN b.built_sqm IS NOT NULL THEN b.built_sqm ELSE b.area_sqm END research_area,
 CASE WHEN b.conflict OR (b.source_built_area IS NOT NULL AND b.built_sqm IS NOT NULL AND b.source_built_area<>b.built_sqm) THEN 'conflicting_measurements'
 WHEN b.source_built_area BETWEEN 15 AND b.area_sqm THEN 'source_built_area'
 WHEN b.built_sqm IS NOT NULL THEN 'cross_listing_scenario' ELSE 'reported_area' END area_basis
 FROM base b
 ), bands AS (
 SELECT s.market,s.listing_id,c.cohort,count(*)::int sample_count,max(c.deal_date) latest_date,
 round(percentile_cont(.25) WITHIN GROUP(ORDER BY c.price_sqm)::numeric) p25_sqm,
 round(percentile_cont(.5) WITHIN GROUP(ORDER BY c.price_sqm)::numeric) median_sqm,
 round(percentile_cont(.75) WITHIN GROUP(ORDER BY c.price_sqm)::numeric) p75_sqm
 FROM subject s JOIN edge_research_market_cohort_cache_v1 c ON c.neighborhood_id=s.neighborhood_id
 AND c.area_sqm BETWEEN s.research_area*.8 AND s.research_area*1.2 AND abs(c.rooms-s.rooms)<=.5
 AND c.deal_date BETWEEN current_date-interval '36 months' AND current_date
 WHERE s.area_basis<>'conflicting_measurements' GROUP BY s.market,s.listing_id,c.cohort
 )
 SELECT s.market,s.listing_id,s.area_sqm AS reported_area,s.research_area,s.area_basis,s.source_url AS area_source_url,
 coalesce(jsonb_agg(jsonb_build_object('cohort',b.cohort,'sample_count',b.sample_count,'latest_date',b.latest_date,
 'p25_sqm',CASE WHEN b.sample_count>=5 THEN b.p25_sqm END,'median_sqm',CASE WHEN b.sample_count>=5 THEN b.median_sqm END,
 'p75_sqm',CASE WHEN b.sample_count>=5 THEN b.p75_sqm END,'low_value',CASE WHEN b.sample_count>=5 THEN round(b.p25_sqm*s.research_area) END,
 'mid_value',CASE WHEN b.sample_count>=5 THEN round(b.median_sqm*s.research_area) END,'high_value',CASE WHEN b.sample_count>=5 THEN round(b.p75_sqm*s.research_area) END)
 ORDER BY b.cohort) FILTER(WHERE b.cohort IS NOT NULL),'[]'::jsonb) AS cohorts,
 max(CASE WHEN b.cohort='pre2000' AND b.sample_count>=5 AND b.latest_date>=current_date-365 AND s.price>0
 THEN round(100*(1-s.price/nullif(b.p25_sqm*s.research_area,0)),1) END) AS conservative_historical_gap_pct,
 coalesce(bool_or(b.cohort='pre2000' AND b.sample_count>=5 AND b.latest_date>=current_date-365 AND s.price>0
 AND s.area_basis IN ('reported_area','source_built_area') AND s.research_area=s.area_sqm
 AND s.price<=.95*b.p25_sqm*s.research_area),false) AS research_signal
 FROM subject s LEFT JOIN bands b USING(market,listing_id)
 GROUP BY s.market,s.listing_id,s.area_sqm,s.research_area,s.area_basis,s.source_url,s.price;

CREATE OR REPLACE VIEW edge_focused_research_v1 AS  WITH base AS MATERIALIZED (
         SELECT s.market,
            s.listing_id,
            s.city,
            s.neighborhood,
            s.address,
            s.url,
            s.price,
            s.area_sqm,
            s.rooms,
            s.floor,
            s.verified_live,
            s.source_url_kind,
            s.comp_count,
            s.latest_comp_date,
            s.indicative_value,
            s.discount_pct,
            s.renewal_matches,
            s.collected_at,
            s.screening_decision,
            w.review_state,
            n.is_focus,
            COALESCE(h.research_signal,false) AS historical_signal,
            (s.address ~ '\s[0-9]+[א-ת]?$'::text) IS TRUE AS house_number_present
           FROM edge_listing_screening_v1 s
             LEFT JOIN neighborhoods n ON n.id = s.neighborhood_id
             LEFT JOIN edge_candidate_market_evidence_v1 h ON h.market=s.market AND h.listing_id=s.listing_id
             LEFT JOIN edge_candidate_workbench w ON w.market=s.market AND w.listing_id=s.listing_id
          WHERE s.market = 'sale'::text AND w.review_state IS DISTINCT FROM 'rejected'::text
        ), eligible AS (
         SELECT b.market,
            b.listing_id,
            b.city,
            b.neighborhood,
            b.address,
            b.url,
            b.price,
            b.area_sqm,
            b.rooms,
            b.floor,
            b.verified_live,
            b.source_url_kind,
            b.comp_count,
            b.latest_comp_date,
            b.indicative_value,
            b.discount_pct,
            b.renewal_matches,
            b.collected_at,
            b.screening_decision,
            b.review_state,
            b.is_focus,
            b.house_number_present,
                CASE
                    WHEN b.review_state = 'researching'::text THEN 0
                    WHEN b.review_state = 'watching'::text THEN 1
                    WHEN b.renewal_matches > 0 THEN 2
                    WHEN (EXISTS ( SELECT 1
                       FROM edge_candidate_reviewed_planning_v1 d
                      WHERE d.market = b.market AND d.listing_id = b.listing_id AND d.city = b.city AND d.address = b.address)) THEN 2
                    WHEN b.is_focus AND b.house_number_present AND b.source_url_kind = 'item'::text AND (b.screening_decision = ANY (ARRAY['review_priority_unverified'::text, 'review_priority_verified'::text])) THEN 3
                    WHEN (b.house_number_present AND b.source_url_kind='item' AND b.historical_signal) THEN 3
                    WHEN b.is_focus AND b.house_number_present AND b.source_url_kind = 'item'::text AND b.comp_count >= 5 AND b.price > 0::numeric AND b.area_sqm > 0::numeric AND b.rooms > 0::numeric THEN 4
                    ELSE 5
                END AS research_tier
           FROM base b
          WHERE (b.review_state = ANY (ARRAY['watching'::text, 'researching'::text])) OR b.renewal_matches > 0 OR (EXISTS ( SELECT 1
                   FROM edge_candidate_reviewed_planning_v1 d
                  WHERE d.market = b.market AND d.listing_id = b.listing_id AND d.city = b.city AND d.address = b.address)) OR (b.house_number_present AND b.source_url_kind='item' AND b.historical_signal) OR b.is_focus AND b.house_number_present AND b.source_url_kind = 'item'::text AND b.comp_count >= 5 AND b.price > 0::numeric AND b.area_sqm > 0::numeric AND b.rooms > 0::numeric
        )
 SELECT market,
    listing_id,
    city,
    neighborhood,
    address,
    url,
    price,
    area_sqm,
    rooms,
    floor,
    verified_live,
    source_url_kind,
    comp_count,
    latest_comp_date,
    indicative_value,
    discount_pct,
    renewal_matches,
    collected_at,
    screening_decision,
    review_state,
    is_focus,
    house_number_present,
    research_tier,
        CASE research_tier
            WHEN 0 THEN 'user_priority'::text
            WHEN 1 THEN 'saved'::text
            WHEN 2 THEN
            CASE
                WHEN renewal_matches > 0 THEN 'official_address'::text
                ELSE 'documented_initiative'::text
            END
            WHEN 3 THEN CASE WHEN screening_decision IN ('review_priority_unverified','review_priority_verified') THEN 'historical_price_gap'::text ELSE 'historical_research_signal'::text END
            ELSE 'address_and_comparables'::text
        END AS research_reason,
        CASE
            WHEN NOT verified_live THEN 'verify_listing'::text
            WHEN NOT house_number_present THEN 'resolve_address'::text
            WHEN renewal_matches = 0 THEN 'check_renewal_address'::text
            WHEN latest_comp_date IS NULL OR latest_comp_date < (CURRENT_DATE - 90) THEN 'refresh_sales'::text
            ELSE 'financial_legal_review'::text
        END AS research_next_step
   FROM eligible e;

CREATE OR REPLACE FUNCTION edge_capture_assessment_changes() RETURNS integer LANGUAGE sql AS $fn$
 WITH screening AS MATERIALIZED (SELECT * FROM edge_listing_screening_v1 WHERE market='sale'),
 assessment AS MATERIALIZED (SELECT * FROM edge_candidate_assessment_v1 WHERE market='sale'),
 focused AS MATERIALIZED (SELECT * FROM edge_focused_research_v1),
 historical AS MATERIALIZED (SELECT * FROM edge_candidate_market_evidence_v1),
 current_state AS MATERIALIZED (
 SELECT s.market,s.listing_id,jsonb_build_object('initial_score',s.initial_score,'price_attractiveness',a.price_attractiveness,
 'evidence_score',a.evidence_score,'verified_live',s.verified_live,'comp_count',s.comp_count,
 'latest_comp_date',s.latest_comp_date,'renewal_matches',s.renewal_matches,'research_reason',f.research_reason,
 'screening_decision',s.screening_decision,'property_type',s.property_fields->>'property_type',
 'research_area',h.research_area,'area_basis',h.area_basis,'historical_gap',h.conservative_historical_gap_pct,'historical_signal',h.research_signal) state
 FROM screening s JOIN assessment a USING(market,listing_id)
 LEFT JOIN focused f USING(market,listing_id) LEFT JOIN historical h USING(market,listing_id)
 ), inserted AS (
 INSERT INTO edge_candidate_assessment_history(market,listing_id,state)
 SELECT c.market,c.listing_id,c.state FROM current_state c
 LEFT JOIN LATERAL(SELECT state FROM edge_candidate_assessment_history h WHERE h.market=c.market AND h.listing_id=c.listing_id ORDER BY id DESC LIMIT 1) h ON true
 WHERE h.state IS DISTINCT FROM c.state RETURNING 1
 ) SELECT count(*)::int FROM inserted;
 $fn$;

CREATE TABLE IF NOT EXISTS edge_reviewed_research_parcels (
 evidence_id bigint PRIMARY KEY REFERENCES edge_research_evidence(id), market text NOT NULL CHECK(market='sale'),
 listing_id text NOT NULL, city text NOT NULL, address text NOT NULL, gush integer NOT NULL CHECK(gush>0),
 helka integer NOT NULL CHECK(helka>0), grade text NOT NULL CHECK(grade IN ('secondary_hint','official_exact')),
 reviewer_note text NOT NULL CHECK(length(trim(reviewer_note))>=10), reviewed_at timestamptz NOT NULL DEFAULT now(),revoked_at timestamptz
);

CREATE OR REPLACE VIEW edge_candidate_parcel_links_v1 AS
 WITH candidates AS MATERIALIZED (SELECT market,listing_id,city,address FROM edge_listing_screening_v1 WHERE market='sale')
 SELECT p.*,c.id city_id,e.source_url,
 EXISTS(SELECT 1 FROM parcels q WHERE q.city_id=c.id AND q.gush=p.gush AND q.helka=p.helka) AS parcel_in_spatial_inventory
 FROM edge_reviewed_research_parcels p JOIN edge_research_evidence e ON e.id=p.evidence_id AND e.market=p.market AND e.listing_id=p.listing_id
 JOIN cities c ON c.name_he=p.city JOIN candidates s ON s.market=p.market AND s.listing_id=p.listing_id AND s.city=p.city AND s.address=p.address
 WHERE p.revoked_at IS NULL AND e.relation='address_attributes_match'
 AND e.facts->>'gush'=p.gush::text AND e.facts->>'helka'=p.helka::text
 AND e.task_key IN ('address_identity','sales_comparables')
 AND (p.grade='secondary_hint' OR (p.grade='official_exact' AND e.source_kind IN ('official_planning','official_transactions') AND e.facts->>'city'=p.city AND e.facts->>'reported_address'=p.address AND e.facts->>'source_type'='official_address_parcel_record'));

CREATE MATERIALIZED VIEW IF NOT EXISTS edge_research_parcel_sales_cache_v1 AS
 WITH raw AS MATERIALIZED (
 SELECT DISTINCT ON(t._edge_source_key) t._edge_source_key source_key,c.id city_id,t.gush,t.chelka,t.sub_chelka,t.deal_date,t.deal_amount,t.asset_area,t.room_num,t.portion,t.year_built,t.deal_nature
 FROM over_fd06f5ae8a4f4120b2758a514ad23499 t JOIN cities c ON c.settlement_code=t.settlement_code
 WHERE t.settlement_code IN ('4000','7400','7900') AND t._edge_source_key IS NOT NULL
 ORDER BY t._edge_source_key,t._edge_seen_at DESC NULLS LAST,t._edge_loaded_at DESC,t._edge_hash
 ), normalized AS MATERIALIZED (
 SELECT source_key,city_id,sub_chelka,year_built,
 CASE WHEN gush~'^[0-9]{1,9}$' THEN gush::int END gush,
 CASE WHEN chelka~'^[0-9]{1,9}$' THEN chelka::int END helka,
 CASE WHEN deal_date~'^(0[1-9]|[12][0-9]|3[01])/(0[1-9]|1[0-2])/202[2-9]$' THEN
 CASE WHEN to_char(make_date(right(deal_date,4)::int,substring(deal_date,4,2)::int,1)+(left(deal_date,2)::int-1),'DD/MM/YYYY')=deal_date THEN make_date(right(deal_date,4)::int,substring(deal_date,4,2)::int,1)+(left(deal_date,2)::int-1) END END deal_date,
 CASE WHEN deal_amount~'^[0-9]{1,12}(\.[0-9]{1,4})?$' THEN deal_amount::numeric END amount_nis,
 CASE WHEN asset_area~'^[0-9]{1,7}(\.[0-9]{1,4})?$' THEN asset_area::numeric END area_sqm,
 CASE WHEN room_num~'^[0-9]{1,2}(\.[0-9]{1,2})?$' THEN room_num::numeric END rooms,
 CASE WHEN portion~'^[0-9]{1,2}(\.[0-9]{1,8})?$' THEN portion::numeric END ownership_fraction
 FROM raw WHERE deal_nature='דירה בבית קומות'
 ) SELECT * FROM normalized WHERE gush>0 AND helka>0 AND deal_date BETWEEN current_date-interval '5 years' AND current_date AND amount_nis>0 AND area_sqm BETWEEN 15 AND 500;

CREATE INDEX IF NOT EXISTS edge_research_parcel_sales_lookup ON edge_research_parcel_sales_cache_v1(city_id,gush,helka,deal_date DESC);

CREATE OR REPLACE VIEW edge_candidate_parcel_sales_v1 AS
 WITH links AS MATERIALIZED (SELECT DISTINCT ON(market,listing_id,city_id,gush,helka) market,listing_id,city_id,gush,helka,grade,source_url FROM edge_candidate_parcel_links_v1 ORDER BY market,listing_id,city_id,gush,helka,(grade='official_exact') DESC,evidence_id)
 SELECT DISTINCT ON(l.market,l.listing_id,l.gush,l.helka,r.sub_chelka,r.deal_date,r.amount_nis,r.area_sqm,r.rooms,r.ownership_fraction)
 l.market,l.listing_id,l.gush,l.helka,l.grade,l.source_url AS parcel_source_url,r.source_key,r.deal_date,r.amount_nis,r.area_sqm,r.rooms,r.ownership_fraction,r.year_built,
 (r.ownership_fraction=1 AND r.rooms BETWEEN 1 AND 10 AND r.amount_nis/nullif(r.area_sqm,0) BETWEEN 3000 AND 100000) IS TRUE AS full_ownership_context
 FROM links l JOIN edge_research_parcel_sales_cache_v1 r USING(city_id,gush,helka)
 ORDER BY l.market,l.listing_id,l.gush,l.helka,r.sub_chelka,r.deal_date,r.amount_nis,r.area_sqm,r.rooms,r.ownership_fraction,r.source_key;

CREATE OR REPLACE VIEW edge_listing_screening_v1 AS  WITH discovery AS (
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
            'discovery'::text AS inventory_state,
            r.payload
           FROM edge_yad2_discovery_references_v1 d
             JOIN yad2_source_records r USING (market, listing_id)
          WHERE d.state = 'awaiting_detail'::text AND (d.scope_id IN ( SELECT yad2_crawl_scopes.id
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
                (m.market='sale' AND ((CASE WHEN coalesce(m.payload->>'built_area_sqm','') ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' THEN abs((m.payload->>'built_area_sqm')::numeric-m.area_sqm)>=greatest(3,m.area_sqm*.05) ELSE false END)
 OR EXISTS(SELECT 1 FROM edge_reviewed_research_measurements_v1 f WHERE f.market=m.market AND f.listing_id=m.listing_id AND f.city=m.city AND f.address=m.address AND f.reported_total_sqm=m.area_sqm AND f.price=m.price AND f.rooms=m.rooms AND f.floor IS NOT DISTINCT FROM m.floor AND abs(f.built_sqm-m.area_sqm)>=greatest(3,m.area_sqm*.05)))) IS TRUE AS area_inconsistent,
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
    CASE WHEN area_inconsistent THEN NULL::numeric ELSE indicative_value END AS indicative_value,
    CASE WHEN area_inconsistent THEN NULL::numeric ELSE discount_pct END AS discount_pct,
    illustrative_gross_yield_pct,
    comparable_examples,
    renewal_matches,
    renewal_source,
        CASE
            WHEN NOT area_inconsistent AND price_points IS NOT NULL THEN price_points + sample_points + completeness_points + verification_points + renewal_points
            ELSE NULL::integer
        END AS initial_score,
    jsonb_build_object('price_gap', CASE WHEN area_inconsistent THEN NULL::integer ELSE price_points END, 'matched_sample', sample_points, 'core_completeness', completeness_points, 'verified_activity', verification_points, 'address_renewal_evidence', renewal_points) AS score_breakdown,
        CASE
            WHEN market = 'rent'::text THEN 'rental_context_only'::text
            WHEN area_inconsistent OR price_points IS NULL THEN 'insufficient_evidence'::text
            WHEN discount_pct >= 12::numeric AND (price_points + sample_points + completeness_points + verification_points + renewal_points) >= 55 THEN
            CASE
                WHEN verified_live THEN 'review_priority_verified'::text
                ELSE 'review_priority_unverified'::text
            END
            ELSE 'watch_or_pass'::text
        END AS screening_decision,
    array_remove(ARRAY[CASE WHEN area_inconsistent THEN 'area_definition_conflict'::text ELSE NULL::text END,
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
    'edge-screen-v1.0'::text AS model_version,
    now() AS evaluated_at
   FROM scored;
