-- Official city/quarter context, never join as if the whole quarter is a neighborhood.
CREATE OR REPLACE VIEW edge_haifa_municipal_population_context_v1 AS
WITH source_rows(area_code,area_name,geography_level,population_2022,population_2023,population_2024) AS (VALUES
('city','חיפה','city',290310,296600,297100),
('1','קריית חיים וקריית שמואל','municipal_quarter',37940,37930,NULL),
('3','העיר התחתית','municipal_quarter',11970,12800,NULL),
('4','מערב חיפה','municipal_quarter',45870,47260,NULL),
('5','הכרמל','municipal_quarter',50310,51560,NULL),
('6','הדר','municipal_quarter',40630,43270,NULL),
('7','נווה שאנן ויזרעאליה','municipal_quarter',38280,37650,NULL),
('8','רמות נווה שאנן','municipal_quarter',22430,20380,NULL),
('9','רמות הכרמל','municipal_quarter',42820,45750,NULL))
SELECT *,round(100.0*(population_2023-population_2022)/NULLIF(population_2022,0),2) AS population_change_2022_2023_pct,
'https://www.haifa.muni.il/wp-content/uploads/2026/04/%D7%93%D7%9E%D7%95%D7%92%D7%A8%D7%A4%D7%99%D7%94-2025.pdf#page=11'::text AS source_url,'שנתון סטטיסטי חיפה 2025, פרק דמוגרפיה, לוח 2.5'::text AS source_title,
'official aggregate; not neighborhood-level; no direct crosswalk or forecast input'::text AS interpretation FROM source_rows;
