-- Pinky Intelligence MVP — PROPOSED SCHEMA ONLY
-- SQLite / Cloudflare D1-compatible draft.
-- DO NOT APPLY until existing Worker, auth model, database engine,
-- naming conventions, ownership rules and current records are audited.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS advertiser_profiles (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  country_code TEXT,
  city_name TEXT,
  preferred_language TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS advertisements (
  id TEXT PRIMARY KEY,
  advertiser_id TEXT NOT NULL REFERENCES advertiser_profiles(id),
  title TEXT NOT NULL,
  destination_url TEXT,
  description TEXT NOT NULL,
  category TEXT,
  offer_text TEXT,
  target_language TEXT,
  target_country_code TEXT,
  target_region TEXT,
  target_city TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','pending_review','active','paused','rejected','archived')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_ads_advertiser_status
  ON advertisements(advertiser_id, status);

CREATE TABLE IF NOT EXISTS publisher_profiles (
  id TEXT PRIMARY KEY,
  auth_user_id TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  country_code TEXT,
  city_name TEXT,
  category TEXT,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending','active','rejected','suspended','expired')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS publisher_channels (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL REFERENCES publisher_profiles(id) ON DELETE CASCADE,
  channel_type TEXT NOT NULL
    CHECK (channel_type IN ('website','telegram','instagram','youtube','tiktok','x','facebook','linkedin','newsletter','podcast','other')),
  public_url TEXT NOT NULL,
  language_codes TEXT,
  audience_category TEXT,
  audience_country_codes TEXT,
  self_reported_followers INTEGER CHECK (self_reported_followers IS NULL OR self_reported_followers >= 0),
  self_reported_average_views INTEGER CHECK (self_reported_average_views IS NULL OR self_reported_average_views >= 0),
  metric_evidence_url TEXT,
  verification_status TEXT NOT NULL DEFAULT 'self_reported'
    CHECK (verification_status IN ('self_reported','submitted_for_review','verified','rejected')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_publisher_status_location
  ON publisher_profiles(status, country_code, city_name);
CREATE INDEX IF NOT EXISTS idx_channel_publisher_type
  ON publisher_channels(publisher_id, channel_type);

CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  advertisement_id TEXT NOT NULL REFERENCES advertisements(id),
  advertiser_id TEXT NOT NULL REFERENCES advertiser_profiles(id),
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','analyzing','planned','awaiting_approval','approved','ready','active','paused','completed','rejected','cancelled','failed')),
  scope_level TEXT NOT NULL DEFAULT 'local'
    CHECK (scope_level IN ('neighborhood','city','region','province','country','continent','global')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS campaign_plan_versions (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id) ON DELETE CASCADE,
  version INTEGER NOT NULL CHECK (version > 0),
  plan_json TEXT NOT NULL,
  explanation TEXT NOT NULL,
  evidence_json TEXT NOT NULL,
  confidence REAL CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id, version)
);

CREATE TABLE IF NOT EXISTS publisher_matches (
  id TEXT PRIMARY KEY,
  campaign_plan_version_id TEXT NOT NULL REFERENCES campaign_plan_versions(id) ON DELETE CASCADE,
  publisher_id TEXT NOT NULL REFERENCES publisher_profiles(id),
  match_score REAL NOT NULL CHECK (match_score >= 0 AND match_score <= 100),
  match_reasons_json TEXT NOT NULL,
  evidence_quality TEXT NOT NULL
    CHECK (evidence_quality IN ('low','medium','high')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_plan_version_id, publisher_id)
);

CREATE TABLE IF NOT EXISTS campaign_approvals (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  plan_version_id TEXT NOT NULL REFERENCES campaign_plan_versions(id),
  approver_user_id TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected','changes_requested')),
  decided_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note TEXT
);

CREATE TABLE IF NOT EXISTS measurement_events (
  id TEXT PRIMARY KEY,
  campaign_id TEXT REFERENCES campaigns(id),
  advertisement_id TEXT NOT NULL REFERENCES advertisements(id),
  publisher_channel_id TEXT REFERENCES publisher_channels(id),
  event_type TEXT NOT NULL
    CHECK (event_type IN ('impression','landing_view','outbound_click','contact_click','lead_confirmed','purchase_confirmed')),
  event_time TEXT NOT NULL,
  coarse_country_code TEXT,
  coarse_region TEXT,
  coarse_city TEXT,
  anonymous_dedupe_key TEXT,
  source TEXT NOT NULL,
  validity_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (validity_status IN ('pending','valid','invalid')),
  consent_state TEXT NOT NULL DEFAULT 'unknown'
    CHECK (consent_state IN ('granted','not_required','denied','unknown')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_measurement_campaign_time
  ON measurement_events(campaign_id, event_time, event_type);
CREATE INDEX IF NOT EXISTS idx_measurement_ad_time
  ON measurement_events(advertisement_id, event_time, event_type);

CREATE TABLE IF NOT EXISTS daily_campaign_metrics (
  id TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL REFERENCES campaigns(id),
  metric_date TEXT NOT NULL,
  coarse_geo_key TEXT NOT NULL DEFAULT 'unspecified',
  valid_impressions INTEGER NOT NULL DEFAULT 0 CHECK (valid_impressions >= 0),
  unique_reach_estimate INTEGER CHECK (unique_reach_estimate IS NULL OR unique_reach_estimate >= 0),
  landing_views INTEGER NOT NULL DEFAULT 0 CHECK (landing_views >= 0),
  outbound_clicks INTEGER NOT NULL DEFAULT 0 CHECK (outbound_clicks >= 0),
  contact_clicks INTEGER NOT NULL DEFAULT 0 CHECK (contact_clicks >= 0),
  confirmed_leads INTEGER NOT NULL DEFAULT 0 CHECK (confirmed_leads >= 0),
  confirmed_purchases INTEGER NOT NULL DEFAULT 0 CHECK (confirmed_purchases >= 0),
  source_coverage REAL CHECK (source_coverage IS NULL OR (source_coverage >= 0 AND source_coverage <= 1)),
  computed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(campaign_id, metric_date, coarse_geo_key)
);

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  actor_user_id TEXT,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Authorization must be enforced in Worker/server code using the authenticated
-- principal. Never trust advertiser_id, publisher_id, approver_user_id or
-- actor_user_id supplied by an untrusted browser request.
-- Do not store raw IP addresses, precise location, or device fingerprints here.
