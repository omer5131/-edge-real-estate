-- Exact municipal address evidence: no expansion of ambiguous number ranges.
INSERT INTO renewal_project_addresses(project_id,street_name,house_number,membership,source_url,note,checked_at)
SELECT id,'גדנ"ע','10','verified','https://www.haifa.muni.il/wp-content/uploads/2026/11/%D7%A8%D7%A9%D7%99%D7%9E%D7%AA-%D7%9B%D7%AA%D7%95%D7%91%D7%95%D7%AA-%D7%91%D7%9E%D7%AA%D7%97%D7%9E%D7%99-%D7%94%D7%AA%D7%97%D7%93%D7%A9%D7%95%D7%AA-%D7%A2%D7%99%D7%A8%D7%95%D7%A0%D7%99%D7%AA-%D7%A0%D7%95%D7%91%D7%9E%D7%91%D7%A8-2026.pdf','Municipal November 2026 list, compound 12, GDNA 10–22, explicit endpoint 10; deposit publication 25 Sep 2026. Address membership, not ownership or permit.',now()
FROM renewal_projects WHERE plan_number='304-1335231' AND NOT EXISTS(SELECT 1 FROM renewal_project_addresses a WHERE a.project_id=renewal_projects.id AND a.street_name='גדנ"ע' AND a.house_number='10');
CREATE TABLE IF NOT EXISTS edge_renewal_plan_parcels (
 project_id uuid NOT NULL REFERENCES renewal_projects(id),
 gush integer NOT NULL, helka integer NOT NULL,
 coverage text NOT NULL CHECK(coverage IN ('whole','partial')),
 source_url text NOT NULL CHECK(source_url LIKE 'https://%'),
 source_document_date date NOT NULL,
 checked_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(project_id,gush,helka)
);
INSERT INTO edge_renewal_plan_parcels(project_id,gush,helka,coverage,source_url,source_document_date)
SELECT p.id,7944,v.helka,v.coverage,'https://apps.land.gov.il/IturTabotData/takanonim/merkaz/4052401.pdf#page=4','2022-08-24'
FROM renewal_projects p CROSS JOIN (VALUES (23,'whole'),(24,'whole'),(25,'whole'),(26,'whole'),(27,'whole'),(28,'whole'),(29,'whole'),(30,'whole'),(31,'whole'),(82,'whole'),(79,'partial'),(104,'partial'),(111,'partial')) v(helka,coverage)
WHERE p.plan_number='408-0517458' ON CONFLICT DO NOTHING;
CREATE OR REPLACE VIEW edge_candidate_decision_readiness_v1 AS
SELECT s.market,s.listing_id,s.address,s.city,s.verified_live,
 CASE WHEN s.address IS NULL OR trim(s.address)='' THEN 'address_missing'
 WHEN s.address !~ '\s+[0-9]+[א-ת]?$' THEN 'house_number_missing'
 WHEN s.renewal_matches>0 THEN 'official_address_match'
 ELSE 'address_not_verified_for_renewal' END renewal_status,
 s.comp_count,s.latest_comp_date,
 (s.comp_count>=5 AND s.latest_comp_date>=current_date-90) IS TRUE fresh_sales,
 coalesce(r.rent_sample_count,0) rent_sample_count,
 (r.rent_pool='verified_asking' AND r.median_rent IS NOT NULL) IS TRUE verified_rent_sample,
 CASE WHEN NOT s.verified_live OR s.address IS NULL OR s.address !~ '\s+[0-9]+[א-ת]?$' OR NOT(s.comp_count>=5 AND coalesce(s.latest_comp_date>=current_date-90,false)) THEN 'research_required'
 ELSE 'financial_and_legal_review_required' END decision_status
FROM edge_listing_screening_v1 s LEFT JOIN edge_candidate_rent_context_v1 r USING(market,listing_id)
WHERE s.market='sale';
