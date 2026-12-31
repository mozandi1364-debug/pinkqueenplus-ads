-- Additive, dormant schema for evidence-first publisher discovery.
-- This migration is intentionally NOT applied to any remote D1 database.
-- No existing user, listing, campaign, prospect, or outreach rows are modified.

CREATE TABLE IF NOT EXISTS pp_publisher_discovery_observations (
  observation_id TEXT PRIMARY KEY,
  idempotency_key TEXT NOT NULL UNIQUE,
  host_key TEXT NOT NULL,
  source_url TEXT NOT NULL,
  canonical_url TEXT,
  observed_at TEXT NOT NULL,
  http_status INTEGER CHECK(http_status IS NULL OR http_status BETWEEN 100 AND 599),
  page_title TEXT CHECK(page_title IS NULL OR length(page_title) <= 300),
  site_name TEXT CHECK(site_name IS NULL OR length(site_name) <= 200),
  description TEXT CHECK(description IS NULL OR length(description) <= 500),
  sector_hints_json TEXT NOT NULL DEFAULT '[]'
    CHECK(json_valid(sector_hints_json) AND json_type(sector_hints_json) = 'array'
      AND length(sector_hints_json) <= 2000),
  ad_links_json TEXT NOT NULL DEFAULT '[]'
    CHECK(json_valid(ad_links_json) AND json_type(ad_links_json) = 'array'
      AND length(ad_links_json) <= 4000),
  evidence_excerpt TEXT CHECK(evidence_excerpt IS NULL OR length(evidence_excerpt) <= 500),
  signal_status TEXT NOT NULL DEFAULT 'candidate'
    CHECK(signal_status IN ('candidate','needs_review','blocked','verified_source')),
  failure_reason TEXT CHECK(failure_reason IS NULL OR length(failure_reason) <= 80),
  run_id TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(length(host_key) BETWEEN 1 AND 253),
  CHECK(length(source_url) BETWEEN 1 AND 2048),
  CHECK(length(run_id) BETWEEN 1 AND 100)
);

CREATE INDEX IF NOT EXISTS idx_pp_publisher_discovery_run
  ON pp_publisher_discovery_observations(run_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_publisher_discovery_status
  ON pp_publisher_discovery_observations(signal_status, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_publisher_discovery_host
  ON pp_publisher_discovery_observations(host_key, observed_at DESC);

CREATE TABLE IF NOT EXISTS pp_publisher_discovery_host_state (
  host_key TEXT PRIMARY KEY,
  last_attempt_at TEXT,
  next_allowed_at TEXT,
  attempt_count INTEGER NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 100),
  failure_count INTEGER NOT NULL DEFAULT 0 CHECK(failure_count BETWEEN 0 AND 100),
  last_failure_reason TEXT CHECK(last_failure_reason IS NULL OR length(last_failure_reason) <= 80),
  last_run_id TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK(length(host_key) BETWEEN 1 AND 253),
  CHECK(last_run_id IS NULL OR length(last_run_id) <= 100)
);

CREATE INDEX IF NOT EXISTS idx_pp_publisher_discovery_host_cooldown
  ON pp_publisher_discovery_host_state(next_allowed_at, updated_at);
