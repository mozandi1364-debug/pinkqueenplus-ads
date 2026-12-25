CREATE TABLE IF NOT EXISTS pp_semantic_match_daily (
  usage_day TEXT PRIMARY KEY,
  requests INTEGER NOT NULL DEFAULT 0,
  neurons_reserved REAL NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
