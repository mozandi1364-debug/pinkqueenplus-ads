CREATE TABLE IF NOT EXISTS pp_users (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  email_verified_at TEXT
);
CREATE TABLE IF NOT EXISTS pp_user_mfa (
  user_id TEXT PRIMARY KEY REFERENCES pp_users(id) ON DELETE CASCADE,
  enabled_at TEXT
);
