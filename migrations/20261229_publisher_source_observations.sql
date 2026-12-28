-- DRAFT ONLY: isolated public-source observations for publisher research.
-- This migration is intentionally NOT applied to any D1 database by this commit.
-- It stores page-level evidence only; it must never create listings, contacts, or outreach.
CREATE TABLE IF NOT EXISTS pp_publisher_source_observations (
  observation_id TEXT PRIMARY KEY,
  normalized_host TEXT NOT NULL,
  page_url TEXT NOT NULL,
  observed_at TEXT NOT NULL,
  http_status INTEGER,
  robots_status TEXT NOT NULL CHECK(robots_status IN ('fetched','not_found','denied','unavailable')),
  page_title TEXT,
  page_description TEXT,
  evidence_type TEXT NOT NULL CHECK(evidence_type IN (
    'advertising_language',
    'media_kit_link',
    'sponsorship_language',
    'partnership_language',
    'no_signal',
    'inconclusive'
  )),
  evidence_excerpt TEXT,
  review_status TEXT NOT NULL DEFAULT 'needs_human_review' CHECK(review_status IN (
    'needs_human_review','reviewed_relevant','reviewed_not_relevant','source_unavailable','stale'
  )),
  reviewer_note TEXT,
  reviewed_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(normalized_host,page_url,observed_at),
  CHECK(length(normalized_host) BETWEEN 1 AND 253),
  CHECK(length(page_url) BETWEEN 8 AND 2048),
  CHECK(evidence_excerpt IS NULL OR length(evidence_excerpt) <= 500)
);

CREATE INDEX IF NOT EXISTS idx_pp_publisher_observations_review
  ON pp_publisher_source_observations(review_status,observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_publisher_observations_host
  ON pp_publisher_source_observations(normalized_host,observed_at DESC);
