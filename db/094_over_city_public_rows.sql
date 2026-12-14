CREATE TABLE IF NOT EXISTS edge_over_city_observations(
 city_code text NOT NULL CHECK(city_code IN ('4000','7400','7900')),
 payload_hash text NOT NULL,
 source_first_seen timestamptz NOT NULL,
 retrieved_at timestamptz NOT NULL DEFAULT now(),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object'),
 PRIMARY KEY(city_code,payload_hash)
);
CREATE INDEX IF NOT EXISTS edge_over_city_seen ON edge_over_city_observations(city_code,source_first_seen DESC);
CREATE TABLE IF NOT EXISTS edge_over_city_sync_state(
 city_code text PRIMARY KEY CHECK(city_code IN ('4000','7400','7900')),
 offset_next int NOT NULL DEFAULT 0 CHECK(offset_next>=0),
 head_fingerprint text, last_page_fingerprint text, scan_started_at timestamptz,
 last_attempt_at timestamptz,last_success_at timestamptz,source_total bigint,
 fetched_count bigint NOT NULL DEFAULT 0,
 status text NOT NULL DEFAULT 'pending',last_error text
);
INSERT INTO edge_over_city_sync_state(city_code) VALUES('4000'),('7400'),('7900') ON CONFLICT DO NOTHING;
