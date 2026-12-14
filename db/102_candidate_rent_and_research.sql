CREATE OR REPLACE VIEW edge_candidate_rent_context_v1 AS
WITH inventory AS MATERIALIZED (
 SELECT market,listing_id,neighborhood_id,area_sqm,rooms,price,url,source_url_kind,verified_live,inventory_state,property_fields->>'property_type' property_type,collected_at,source_observed_at
 FROM edge_listing_screening_v1
), matched AS (
 SELECT s.listing_id,r.listing_id rent_id,r.price,r.area_sqm,r.rooms,r.url,r.collected_at,r.source_observed_at,r.verified_live,
 CASE WHEN r.verified_live THEN 'verified_asking' ELSE 'discovery_asking' END pool,
 row_number() OVER(PARTITION BY s.listing_id,r.verified_live ORDER BY abs(r.area_sqm-s.area_sqm)/nullif(s.area_sqm,0)+abs(r.rooms-s.rooms),r.listing_id) rn
 FROM inventory s JOIN inventory r ON r.neighborhood_id=s.neighborhood_id AND r.market='rent'
 AND r.area_sqm BETWEEN s.area_sqm*.8 AND s.area_sqm*1.2 AND abs(r.rooms-s.rooms)<=.5
 WHERE s.market='sale' AND s.property_type IN ('דירה','apartment') AND r.property_type IN ('דירה','apartment')
 AND s.area_sqm>0 AND r.price BETWEEN 500 AND 50000 AND r.source_url_kind='item' AND (r.verified_live OR r.inventory_state='discovery')
), samples AS (
 SELECT listing_id,pool,count(*)::int sample_count,max(collected_at) latest_retrieval,max(source_observed_at) latest_observation,
 CASE WHEN count(*)>=5 THEN round(percentile_cont(.5) WITHIN GROUP(ORDER BY price)::numeric) END median_rent,
 jsonb_agg(jsonb_build_object('id',rent_id,'price',price,'area_sqm',area_sqm,'rooms',rooms,'url',url,'verified_live',verified_live,'collected_at',collected_at) ORDER BY rn) FILTER(WHERE rn<=5) examples
 FROM matched GROUP BY 1,2
), choice AS (
 SELECT DISTINCT ON(listing_id) * FROM samples ORDER BY listing_id,(sample_count>=5) DESC,(pool='verified_asking') DESC,sample_count DESC,pool
)
SELECT 'sale'::text market,s.listing_id,coalesce(c.sample_count,0) rent_sample_count,c.pool rent_pool,c.median_rent,c.latest_retrieval,c.latest_observation,c.examples,
 CASE WHEN c.median_rent IS NOT NULL AND s.price>0 THEN round(1200*c.median_rent/s.price,2) END illustrative_gross_yield_pct
FROM inventory s LEFT JOIN choice c USING(listing_id) WHERE s.market='sale';

CREATE OR REPLACE VIEW edge_candidate_research_queue_v1 AS
SELECT s.market,s.listing_id,t.task_key,t.priority,t.label,t.required_evidence
FROM edge_listing_screening_v1 s
CROSS JOIN LATERAL (VALUES
 ('source_reference',10,'איתור קישור ישיר למודעה','מזהה מודעה וקישור תואם',s.source_url_kind IS DISTINCT FROM 'item'),
 ('verify_activity',20,'אימות פעילות ומחיר מבוקש','תצפית מקור עדכנית ומחיר מאומת',NOT s.verified_live),
 ('address_identity',30,'אימות כתובת ובניין','רחוב, מספר בית וראיה לזהות הבניין',s.address IS NULL OR s.address !~ '[0-9]'),
 ('neighborhood_mapping',35,'השלמת שיוך שכונה','שיוך גיאוגרפי מתועד',s.neighborhood_id IS NULL),
 ('property_details',40,'השלמת פרטי נכס','שטח, חדרים, סוג נכס, מצב, קומה ומאפיינים',s.area_sqm IS NULL OR s.rooms IS NULL OR s.property_fields->>'property_type' IS NULL OR s.property_fields->>'condition' IS NULL),
 ('sales_comparables',50,'השלמת עסקאות השוואה','לפחות 5 עסקאות סגורות מתאימות ומועד העסקה האחרונה',s.market='sale' AND (s.comp_count<5 OR s.latest_comp_date IS NULL OR s.latest_comp_date<current_date-90)),
 ('rent_evidence',60,'אימות שכירות צפויה','מדגם שכירות תואם ועדכני או הערכה ידנית מתועדת',s.market='sale'),
 ('renewal_membership',70,'בדיקת התחדשות עירונית בכתובת','מקור תכנוני וזיהוי בניין; אין הסקה משכונה בלבד',s.market='sale'),
 ('financial_inputs',80,'אימות הנחות מימון ועלויות','ריבית, הון עצמי, מסים, שכירות, הוצאות ותרחיש יציאה',s.market='sale')
) t(task_key,priority,label,required_evidence,needed)
WHERE t.needed IS TRUE;
