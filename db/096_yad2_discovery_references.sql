CREATE OR REPLACE VIEW edge_yad2_discovery_references_v1 AS
WITH refs AS (
 SELECT r.market,r.listing_id,r.scope_id,r.state,r.collected_at,r.payload,
 r.context->>'source_url' AS context_url,p.url AS acquisition_url,
 CASE WHEN r.payload->>'url' ~ '^https://(www\.)?yad2\.co\.il/realestate/item/([a-zA-Z0-9_-]+/)?[a-zA-Z0-9_-]+/?(\?.*)?$'
  AND regexp_replace(split_part(r.payload->>'url','?',1),'^.*/([^/]+)/?$','\1')=r.listing_id THEN r.payload->>'url'
 WHEN r.context->>'source_url' ~ '^https://(www\.)?yad2\.co\.il/realestate/item/([a-zA-Z0-9_-]+/)?[a-zA-Z0-9_-]+/?(\?.*)?$'
  AND regexp_replace(split_part(r.context->>'source_url','?',1),'^.*/([^/]+)/?$','\1')=r.listing_id THEN r.context->>'source_url'
 END item_url
 FROM yad2_source_records r JOIN yad2_source_pages p ON p.id=r.page_id
)
SELECT market,listing_id,scope_id,state,collected_at,
 payload->>'city' city,payload->>'neighborhood' neighborhood,payload->>'address' address,
 CASE WHEN payload->>'price' ~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' THEN (payload->>'price')::numeric END price,
 CASE WHEN payload->>'rooms' ~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' THEN (payload->>'rooms')::numeric END rooms,
 CASE WHEN payload->>'area_sqm' ~ '^[0-9]{1,6}(\.[0-9]{1,2})?$' THEN (payload->>'area_sqm')::numeric END area_sqm,
 payload->>'floor' floor,item_url,acquisition_url,
 COALESCE(item_url,CASE WHEN acquisition_url ~ '^https://(www\.)?yad2\.co\.il/realestate/(forsale|rent)(/|\?|$)' THEN acquisition_url END) AS url,
 CASE WHEN item_url IS NOT NULL THEN 'item' WHEN acquisition_url ~ '^https://(www\.)?yad2\.co\.il/realestate/(forsale|rent)(/|\?|$)' THEN 'search' ELSE 'missing' END source_url_kind
FROM refs;
