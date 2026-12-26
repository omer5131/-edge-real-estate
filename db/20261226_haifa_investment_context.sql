-- Haifa investment decision context. Research-only views; no source mutation.
-- Forecast inputs are explicit user assumptions, not predictions. Missing data remains visible.

CREATE OR REPLACE VIEW edge_haifa_neighborhood_outlook_v1 AS
WITH base AS (
 SELECT n.id AS neighborhood_id,n.name_he AS neighborhood,n.is_focus,
 m.comparison_pool,m.latest_deal_date,m.transaction_count_12m,m.median_price_sqm_12m,m.price_change_1y,m.price_change_3y,m.sample_confidence,
 c.observation_year,c.population,c.population_growth_from_2022_pct,c.profile_quality,c.safe_for_score,
 i.sale_discovered,i.rent_discovered,i.sale_verified,i.rent_verified,i.indicative_discovered_rent,i.indicative_rent_sample,
 p.mapped_projects,p.approved_projects,p.implementation_projects,p.reported_existing_units,p.reported_planned_units,
 t.mapped_transport_projects
 FROM neighborhoods n JOIN cities z ON z.id=n.city_id
 LEFT JOIN edge_research_area_metrics_v1 m ON m.neighborhood_id=n.id
 LEFT JOIN LATERAL(SELECT * FROM semantic_neighborhood_cbs_profile c WHERE c.neighborhood_id=n.id ORDER BY observation_year DESC NULLS LAST LIMIT 1)c ON true
 LEFT JOIN edge_research_area_inventory_v1 i ON i.neighborhood_id=n.id
 LEFT JOIN LATERAL (
 SELECT count(*)::int mapped_projects,
 count(*) FILTER(WHERE status LIKE 'תכנית מאושרת%')::int approved_projects,
 count(*) FILTER(WHERE status LIKE '%אחרי%רישוי%' OR status LIKE '%במימוש%' OR in_execution IS TRUE)::int implementation_projects,
 sum(existing_units) FILTER(WHERE existing_units>0 AND planned_units>=existing_units) AS reported_existing_units,
 sum(planned_units) FILTER(WHERE existing_units>0 AND planned_units>=existing_units) AS reported_planned_units
 FROM renewal_projects p WHERE p.neighborhood_id=n.id AND p.city_id=z.id AND NULLIF(plan_number,'') IS NOT NULL
 )p ON true
 LEFT JOIN LATERAL (SELECT count(*)::int mapped_transport_projects FROM infrastructure_projects t WHERE t.neighborhood_id=n.id)t ON true
 WHERE z.name_he='חיפה'
), signals AS (
 SELECT *, current_date-latest_deal_date AS sale_data_age_days,
 (COALESCE(transaction_count_12m,0)>=20 AND latest_deal_date>=current_date-90 AND median_price_sqm_12m>0) IS TRUE AS market_ready,
 (safe_for_score IS TRUE AND observation_year>=extract(year from current_date)::int-3) AS demographic_ready,
 COALESCE(sale_verified,0)>0 AS sale_inventory_ready,
 COALESCE(rent_verified,0)>=5 AS rent_inventory_ready
 FROM base
)
SELECT *, CASE WHEN market_ready AND demographic_ready AND sale_inventory_ready AND rent_inventory_ready AND mapped_transport_projects>0 THEN 'evaluate_with_scenarios' ELSE 'research_only_no_price_forecast' END AS forecast_readiness,
 CASE WHEN approved_projects>0 AND implementation_projects>0 THEN 'mapped_approval_and_execution_signals'
 WHEN approved_projects>0 THEN 'mapped_approved_pipeline'
 WHEN mapped_projects>0 THEN 'mapped_early_or_unknown_stage'
 ELSE 'no_direct_project_mapping_not_no_renewal' END AS renewal_signal,
 CASE WHEN is_focus AND approved_projects>0 THEN 'priority_existing_target'
 WHEN mapped_projects>0 THEN 'investigate_mapped_pipeline'
 WHEN COALESCE(price_change_1y,0)>0 AND COALESCE(transaction_count_12m,0)>=10 THEN 'investigate_historical_momentum'
 ELSE 'complete_coverage' END AS research_priority,
 array_remove(ARRAY[CASE WHEN NOT market_ready THEN 'fresh_full_rights_sales' END,CASE WHEN NOT demographic_ready THEN 'validated_demographic_crosswalk' END,CASE WHEN NOT sale_inventory_ready THEN 'verified_live_sale_inventory' END,CASE WHEN NOT rent_inventory_ready THEN 'verified_rental_sample' END,CASE WHEN mapped_projects=0 THEN 'project_neighborhood_mapping' END,CASE WHEN COALESCE(mapped_transport_projects,0)=0 THEN 'transport_project_mapping' END],NULL) AS missing_evidence
FROM signals;

CREATE OR REPLACE VIEW edge_haifa_acquisition_coverage_v1 AS
SELECT s.id AS scope_id,s.market,s.enabled,s.backfill_completed_at,s.last_completed_at,s.cycle_pages AS checkpoint_completed_pages,s.cursor_url,s.last_error,
 COALESCE(r.staged_total,0) AS staged_total,COALESCE(r.awaiting_detail,0) AS awaiting_detail,
 COALESCE(r.ready,0) AS ready,COALESCE(r.processed,0) AS processed,COALESCE(r.filtered,0) AS filtered,
 COALESCE(r.pending_search,0) AS pending_search,COALESCE(r.pending_feed,0) AS pending_feed,
 COALESCE(p.saved_pages,0) AS validated_feed_pages_saved,COALESCE(p.pending_pages,0) AS validated_feed_pages_pending,
 p.latest_page_at,p.latest_reported_total,p.latest_reported_pages,
 CASE WHEN p.latest_reported_pages>0 THEN round(100.0*COALESCE(p.saved_pages,0)/p.latest_reported_pages,2) END AS indicative_page_coverage_pct,
 CASE WHEN s.backfill_completed_at IS NULL OR s.cycle_id IS NOT NULL OR s.last_error IS NOT NULL THEN 'incomplete_no_exhaustive_claim' ELSE 'bounded_cycle_completed_not_exhaustive' END AS coverage_status
 FROM yad2_crawl_scopes s
 LEFT JOIN LATERAL (SELECT count(*) staged_total,count(*) FILTER(WHERE state='awaiting_detail') awaiting_detail,count(*) FILTER(WHERE state='ready') ready,count(*) FILTER(WHERE state='processed') processed,count(*) FILTER(WHERE state='filtered') filtered,count(*) FILTER(WHERE state='awaiting_detail' AND provider='web-search') pending_search,count(*) FILTER(WHERE state='awaiting_detail' AND provider='agent-browser') pending_feed FROM yad2_source_records r WHERE r.scope_id=s.id)r ON true
 LEFT JOIN LATERAL (SELECT count(DISTINCT url) saved_pages,count(*) FILTER(WHERE completed_at IS NULL) pending_pages,max(collected_at) latest_page_at,(array_agg(NULLIF(payload->>'source_total','')::int ORDER BY collected_at DESC))[1] latest_reported_total,(array_agg(NULLIF(payload->>'source_pages','')::int ORDER BY collected_at DESC))[1] latest_reported_pages FROM yad2_source_pages p WHERE p.scope_id=s.id AND p.provider='agent-browser' AND p.crawl_id=s.cycle_id)p ON true
 WHERE s.id IN ('recent-haifa-sale','recent-haifa-rent');

CREATE OR REPLACE VIEW edge_haifa_recent_observed_inventory_v1 AS
WITH latest AS (
 SELECT DISTINCT ON (o.market,o.listing_id) o.* FROM edge_yad2_observations o
 JOIN yad2_source_records r USING(market,listing_id)
 WHERE r.scope_id IN ('recent-haifa-sale','recent-haifa-rent') AND o.observation_kind IN ('live_detail','live_feed') AND o.source_observed_at<=now()
 ORDER BY o.market,o.listing_id,(o.observation_kind='live_detail') DESC,o.source_observed_at DESC
)
SELECT o.market,o.listing_id,o.source_url,o.observation_kind,o.source_observed_at,o.payload->>'address' AS address,o.payload->>'neighborhood' AS neighborhood,
 o.payload->>'property_type' AS property_type,o.payload->>'price' AS asking_price,o.payload->>'area_sqm' AS advertised_area,o.payload->>'published_at' AS original_publication,
 r.state AS staging_state,r.reason,
 (o.observation_kind='live_detail' AND o.evidence->>'active_verified'='true' AND o.source_observed_at>=now()-interval '7 days') IS TRUE AS recently_observed_detail,
 (NULLIF(trim(o.evidence->>'license_reference'),'') IS NOT NULL) AS source_permission_documented,
 CASE WHEN r.state='filtered' AND r.reason LIKE '%publication_window%' THEN 'older_observed_research_only'
 WHEN r.state='processed' THEN 'processed_check_source_permission'
 ELSE 'pending_or_unverified' END AS research_status
FROM latest o JOIN yad2_source_records r USING(market,listing_id);

CREATE OR REPLACE VIEW edge_haifa_expansion_watchlist_v1 AS
WITH leads(neighborhood,planning_context,source_url,planning_signal) AS (VALUES
 ('קריית אליעזר','חפ/2370 תכנית אב אושרה בוועדה המקומית ב-2020','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/kiryat-eliezer/','approved_masterplan'),
 ('קריית אליהו','חפ/2370 תכנית אב משותפת לקריית אליעזר','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/kiryat-eliezer/','approved_masterplan'),
 ('קריית שפרינצק','חפ/2320 תכנית אב; יש לבדוק תכניות מפורטות בנפרד','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/ramat-shaul/','masterplan_context'),
 ('רמת שאול','חפ/2320 תכנית אב; תהליך שיתוף ציבור ב-2026','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/ramat-shaul/','masterplan_context'),
 ('נווה דוד','חפ/2350 תכנית שכונות החוף','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/coastal-neighborhoods/','masterplan_context'),
 ('שער העליה','חפ/2350 תכנית שכונות החוף','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/coastal-neighborhoods/','masterplan_context'),
 ('עין הים','חפ/2350 תכנית שכונות החוף','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/coastal-neighborhoods/','masterplan_context'),
 ('נווה יוסף','תכנית האב לשכונות המזרחיות בעבודה','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/eastern-neighborhoods/','early_masterplan'),
 ('תל עמל','תכנית האב לשכונות המזרחיות בעבודה','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/eastern-neighborhoods/','early_masterplan'),
 ('נווה פז','תכנית האב לשכונות המזרחיות בעבודה','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/eastern-neighborhoods/','early_masterplan'),
 ('חליסה','תכנית האב לשכונות המזרחיות בעבודה','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/eastern-neighborhoods/','early_masterplan'),
 ('נווה שאנן','תכנית אב מזרח ומערב בשיתוף ציבור; מבוססת על חפ/2550','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/nave-shaanan/','early_masterplan'),
 ('רמות רמז','כלולה בתכנית אסטרטגית נווה שאנן רבתי חפ/2550','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/nave-shaanan/','strategic_context'),
 ('קריית חיים מערבית','חפ/2390 תכנית אב בתהליך עדכון','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/kiryat-haim/','masterplan_update'),
 ('סירקין-תלפיות','מסגרת אסטרטגית להתחדשות מתחם השוק','https://www.haifa.muni.il/development-and-construction/urban-planning/urban-renewal/blueprint/hadar/','strategic_context')
)
SELECT l.*,DATE '2026-12-26' AS reviewed_on,n.neighborhood_id,n.transaction_count_12m,n.latest_deal_date,n.median_price_sqm_12m,n.price_change_1y,n.forecast_readiness,n.research_priority,
 CASE WHEN n.neighborhood_id IS NULL THEN 'establish_canonical_geography_and_collect' ELSE 'complete_neighborhood_evidence' END AS next_action,
 'Area-level lead only; not building eligibility or price forecast'::text AS interpretation
FROM leads l LEFT JOIN edge_haifa_neighborhood_outlook_v1 n USING(neighborhood);

CREATE OR REPLACE VIEW edge_haifa_deal_context_v1 AS
SELECT s.market,s.listing_id,s.address,s.neighborhood,s.neighborhood_id,s.price,s.rooms,s.area_sqm,s.asking_price_sqm,s.published_at,s.verified_live,s.inventory_state,
 s.comp_count,s.comparison_pool,s.latest_comp_date,s.median_pp_sqm,s.discount_pct AS indicative_historical_gap_pct,
 me.research_area,me.area_basis,me.conservative_historical_gap_pct,me.research_signal,
 a.price_attractiveness,a.evidence_score,a.evidence_grade,a.next_step,d.decision_status,d.renewal_status,
 o.median_price_sqm_12m AS neighborhood_historical_median_pp_sqm,o.price_change_1y,o.price_change_3y,o.sale_data_age_days,o.renewal_signal,o.research_priority,o.forecast_readiness,o.missing_evidence,
 CASE WHEN s.verified_live AND COALESCE(s.comp_count,0)>=5 AND s.latest_comp_date>=current_date-90 AND d.decision_status IS NOT NULL THEN 'review_decision_status' ELSE 'research_only' END AS comparison_readiness
 FROM edge_listing_screening_v1 s
 LEFT JOIN edge_candidate_market_evidence_v1 me USING(market,listing_id)
 LEFT JOIN edge_candidate_assessment_v1 a USING(market,listing_id)
 LEFT JOIN edge_candidate_decision_readiness_v1 d USING(market,listing_id)
 LEFT JOIN edge_haifa_neighborhood_outlook_v1 o ON o.neighborhood_id=s.neighborhood_id
 WHERE s.market='sale' AND s.city='חיפה';

CREATE OR REPLACE FUNCTION edge_investment_scenario_v1(
 purchase_nis numeric, monthly_rent_nis numeric, annual_operating_nis numeric,
 acquisition_and_renovation_nis numeric, holding_years integer, assumed_annual_growth_pct numeric,
 assumed_sale_cost_pct numeric, vacancy_pct numeric)
 RETURNS TABLE(total_initial_cost numeric,annual_net_rent_before_financing_tax numeric,
 net_rental_yield_pct numeric,assumed_exit_price numeric,net_exit_before_tax numeric,
 total_profit_before_financing_tax numeric,holding_period_return_pct numeric,
 break_even_exit_price_before_financing_tax numeric)
 LANGUAGE sql IMMUTABLE AS $$
 WITH validated AS (SELECT purchase_nis+acquisition_and_renovation_nis AS cost,
 12*monthly_rent_nis*(1-vacancy_pct/100)-annual_operating_nis AS net_rent,
 purchase_nis*power(1+assumed_annual_growth_pct/100,holding_years) AS exit_price
 WHERE purchase_nis>0 AND monthly_rent_nis>=0 AND annual_operating_nis>=0 AND acquisition_and_renovation_nis>=0 AND holding_years BETWEEN 1 AND 50 AND assumed_annual_growth_pct>-100 AND assumed_annual_growth_pct<=100 AND assumed_sale_cost_pct>=0 AND assumed_sale_cost_pct<100 AND vacancy_pct BETWEEN 0 AND 100)
 SELECT round(cost,2),round(net_rent,2),round(100*net_rent/cost,2),round(exit_price,2),
 round(exit_price*(1-assumed_sale_cost_pct/100),2),
 round(exit_price*(1-assumed_sale_cost_pct/100)+net_rent*holding_years-cost,2),
 round(100*(exit_price*(1-assumed_sale_cost_pct/100)+net_rent*holding_years-cost)/cost,2),
 round(greatest(0,cost-net_rent*holding_years)/(1-assumed_sale_cost_pct/100),2)
 FROM validated
 $$;
