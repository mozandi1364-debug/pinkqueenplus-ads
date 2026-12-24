-- Evidence-backed prospect candidates for the initial six-market rollout.
-- This table is intentionally separate from outreach contacts and marketplace listings.
CREATE TABLE IF NOT EXISTS pp_prospect_candidates (
  prospect_id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  country_code TEXT NOT NULL CHECK(country_code IN ('IN','CN','SG','VN','MY','ID')),
  website_url TEXT NOT NULL,
  website_host TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_type TEXT NOT NULL CHECK(source_type IN (
    'government_startup_directory','government_ecosystem_directory','government_sme_platform',
    'government_business_registry','government_business_support','government_sme_support',
    'ecosystem_directory','startup_ecosystem_directory','user_submitted'
  )),
  observed_at TEXT NOT NULL,
  evidence_excerpt TEXT NOT NULL,
  industry TEXT,
  city TEXT,
  discovery_language_hint TEXT,
  evidence_score INTEGER NOT NULL DEFAULT 0 CHECK(evidence_score BETWEEN 0 AND 100),
  review_status TEXT NOT NULL DEFAULT 'new' CHECK(review_status IN ('new','needs_more_evidence','qualified_for_human_review','reviewed','not_relevant')),
  review_note TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(country_code,website_host)
);
CREATE INDEX IF NOT EXISTS idx_pp_prospect_review
  ON pp_prospect_candidates(review_status,evidence_score DESC,observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_prospect_country
  ON pp_prospect_candidates(country_code,industry,city);
