CREATE TABLE IF NOT EXISTS edge_candidate_workbench (
 market text NOT NULL CHECK(market IN ('sale','rent')),
 listing_id text NOT NULL CHECK(length(listing_id) BETWEEN 1 AND 128),
 review_state text NOT NULL CHECK(review_state IN ('watching','researching','rejected')),
 note text CHECK(length(note)<=2000),
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(market,listing_id)
);
