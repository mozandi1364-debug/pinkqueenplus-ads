-- Staging and production rate-limit persistence used by Worker limited().
-- Additive and safe to apply once per database.
CREATE TABLE IF NOT EXISTS pp_rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0 CHECK(count >= 0),
  window_start INTEGER NOT NULL
);
