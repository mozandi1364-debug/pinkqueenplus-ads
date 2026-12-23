-- Website-specific advertising intelligence agents.
-- Agents only analyze publisher-submitted public listing fields; they do not crawl arbitrary hosts.
ALTER TABLE pp_hive_tasks ADD COLUMN site_key TEXT;
CREATE INDEX IF NOT EXISTS idx_pp_hive_tasks_site ON pp_hive_tasks(site_key,status,available_at);
CREATE TABLE IF NOT EXISTS pp_hive_site_agents (
  site_key TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL UNIQUE,
  domain TEXT NOT NULL,
  source_listing_id TEXT,
  country TEXT,
  language TEXT,
  category TEXT,
  media_format TEXT,
  audience_description TEXT,
  listing_count INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','queued','paused','error')),
  next_run INTEGER NOT NULL DEFAULT (unixepoch()),
  last_run INTEGER,
  last_result_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_site_agents_due ON pp_hive_site_agents(status,next_run);
