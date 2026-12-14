CREATE TABLE IF NOT EXISTS edge_listing_screening_first_review(
 market text NOT NULL CHECK(market IN ('sale','rent')),
 listing_id text NOT NULL,model_version text NOT NULL,
 first_evaluated_at timestamptz NOT NULL DEFAULT now(),
 inventory_state text NOT NULL,source_url text,verified_live boolean NOT NULL,
 initial_score int CHECK(initial_score BETWEEN 0 AND 100),
 screening_decision text NOT NULL,
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='object'),
 PRIMARY KEY(market,listing_id,model_version)
);
CREATE OR REPLACE FUNCTION edge_capture_first_screening() RETURNS bigint LANGUAGE sql AS $$
 WITH inserted AS (
 INSERT INTO edge_listing_screening_first_review(market,listing_id,model_version,inventory_state,source_url,verified_live,initial_score,screening_decision,evidence)
 SELECT market,listing_id,model_version,inventory_state,url,verified_live,initial_score,screening_decision,
 jsonb_build_object('price',price,'sqm',area_sqm,'rooms',rooms,'neighborhood_id',neighborhood_id,'comparison_pool',comparison_pool,'comp_count',comp_count,'latest_comp_date',latest_comp_date,'median_pp_sqm',median_pp_sqm,'indicative_value',indicative_value,'discount_pct',discount_pct,'score_breakdown',score_breakdown,'quality_flags',quality_flags,'comparables',comparable_examples,'source_observed_at',source_observed_at,'collected_at',collected_at)
 FROM edge_listing_screening_v1
 ON CONFLICT DO NOTHING RETURNING 1
 ) SELECT count(*) FROM inserted
$$;
