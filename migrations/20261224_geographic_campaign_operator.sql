-- Autonomous owned-channel geographic campaign operator. Additive only.
CREATE TABLE IF NOT EXISTS pp_campaign_operator_runs (
 run_id TEXT PRIMARY KEY, geo_key TEXT NOT NULL, action_key TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('completed','skipped','failed')),
 result_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(geo_key,action_key)
);
CREATE TABLE IF NOT EXISTS pp_campaign_operator_assets (
 asset_id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, geo_key TEXT NOT NULL UNIQUE,
 country_code TEXT NOT NULL, language TEXT NOT NULL, title TEXT NOT NULL,
 description TEXT NOT NULL, body TEXT NOT NULL, cta_url TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft','published','paused')),
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_campaign_operator_assets_geo ON pp_campaign_operator_assets(geo_key,status);
