-- Run after db/20261226_haifa_investment_context.sql.
-- Each query must return zero violations.
SELECT 'duplicate_neighborhoods' test,count(*) violations FROM (SELECT neighborhood_id FROM edge_haifa_neighborhood_outlook_v1 GROUP BY 1 HAVING count(*)>1)x;
SELECT 'forecast_without_evidence' test,count(*) violations FROM edge_haifa_neighborhood_outlook_v1 WHERE forecast_readiness='evaluate_with_scenarios' AND (NOT market_ready OR NOT demographic_ready OR NOT sale_inventory_ready OR NOT rent_inventory_ready OR COALESCE(mapped_transport_projects,0)=0);
SELECT 'incomplete_claim' test,count(*) violations FROM edge_haifa_acquisition_coverage_v1 WHERE backfill_completed_at IS NULL AND coverage_status<>'incomplete_no_exhaustive_claim';
SELECT 'duplicate_deals' test,count(*) violations FROM (SELECT listing_id FROM edge_haifa_deal_context_v1 GROUP BY 1 HAVING count(*)>1)x;
SELECT 'invalid_scenario' test,count(*) violations FROM edge_investment_scenario_v1(0,3000,6000,50000,3,0,2,5);
SELECT 'scenario_math' test,CASE WHEN count(*)=1 AND min(total_initial_cost)=1050000 AND min(annual_net_rent_before_financing_tax)=28200 AND min(total_profit_before_financing_tax)=14600 THEN 0 ELSE 1 END violations FROM edge_investment_scenario_v1(1000000,3000,6000,50000,3,0,2,5);
