-- Unverified provider candidate rows. Never directly union into comparable_transactions.
CREATE TABLE IF NOT EXISTS edge_apify_transaction_candidates (
 source_key text PRIMARY KEY CHECK (source_key ~ '^[0-9a-f]{64}$'),
 source_id text NOT NULL CHECK (source_id='apify_swerve_nadlan_deals'),
 city text NOT NULL,
 deal_date date NOT NULL,
 amount_nis numeric NOT NULL CHECK (amount_nis>0),
 area_sqm numeric NOT NULL CHECK (area_sqm>0),
 payload jsonb NOT NULL,
 first_seen_at timestamptz NOT NULL DEFAULT now(),
 last_seen_at timestamptz NOT NULL DEFAULT now(),
 verification_state text NOT NULL DEFAULT 'candidate_unverified'
 CHECK (verification_state IN ('candidate_unverified','verified','rejected'))
);
CREATE INDEX IF NOT EXISTS edge_apify_transaction_candidates_city_date ON edge_apify_transaction_candidates(city,deal_date DESC);
