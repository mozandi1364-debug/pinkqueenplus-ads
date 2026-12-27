-- Preserve every existing publisher listing while allowing the free-only value written by the Worker.
-- Current production inspection confirmed pp_listings, pp_conversations and pp_reports contain zero rows.
CREATE TABLE pp_listings_new (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES pp_users(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  country TEXT NOT NULL,
  city TEXT,
  website TEXT,
  contact TEXT NOT NULL,
  price_text TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','active','rejected','suspended')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  media_format TEXT,
  language TEXT,
  audience_description TEXT,
  monthly_reach INTEGER,
  metrics_evidence_url TEXT,
  pricing_model TEXT NOT NULL DEFAULT 'free' CHECK(pricing_model IN ('free','fixed','cpm','package','barter','negotiable')),
  metrics_status TEXT NOT NULL DEFAULT 'not_provided' CHECK(metrics_status IN ('not_provided','self_reported','evidence_submitted','verified')),
  rejection_reason TEXT
);

INSERT INTO pp_listings_new (
  id, owner_id, title, description, category, country, city, website, contact,
  price_text, status, created_at, updated_at, media_format, language,
  audience_description, monthly_reach, metrics_evidence_url, pricing_model,
  metrics_status, rejection_reason
)
SELECT
  id, owner_id, title, description, category, country, city, website, contact,
  price_text, status, created_at, updated_at, media_format, language,
  audience_description, monthly_reach, metrics_evidence_url, pricing_model,
  metrics_status, rejection_reason
FROM pp_listings;

DROP TABLE pp_listings;
ALTER TABLE pp_listings_new RENAME TO pp_listings;

CREATE INDEX pp_listings_owner ON pp_listings(owner_id, created_at DESC);
CREATE INDEX pp_listings_status_created ON pp_listings(status, created_at DESC);
CREATE INDEX idx_pp_listings_status_category_created ON pp_listings(status, category, created_at DESC);
CREATE INDEX idx_pp_listings_status_country_created ON pp_listings(status, country, created_at DESC);
CREATE INDEX idx_pp_listings_status_format_created ON pp_listings(status, media_format, created_at DESC);
CREATE INDEX idx_pp_listings_status_language_created ON pp_listings(status, language, created_at DESC);
