-- Ranked public-domain candidates are not verified sites or active agents.
CREATE TABLE IF NOT EXISTS pp_hive_domain_candidates (
  domain TEXT PRIMARY KEY,
  rank INTEGER NOT NULL CHECK(rank BETWEEN 1 AND 1000000),
  source TEXT NOT NULL DEFAULT 'tranco',
  list_id TEXT,
  status TEXT NOT NULL DEFAULT 'candidate' CHECK(status IN ('candidate','reviewed','opted_in','reachable','blocked','retired')),
  first_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_domain_candidates_rank ON pp_hive_domain_candidates(rank);
CREATE INDEX IF NOT EXISTS idx_pp_hive_domain_candidates_status ON pp_hive_domain_candidates(status,last_seen);
