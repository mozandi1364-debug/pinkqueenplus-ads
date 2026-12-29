-- Named moderator access and hashed browser-session storage.
-- Additive only. This migration is NOT applied to any D1 database by this commit.
-- Moderator grants are explicit; ordinary advertiser/publisher roles do not imply moderation access.

CREATE TABLE IF NOT EXISTS pp_moderator_access (
  user_id TEXT PRIMARY KEY REFERENCES pp_users(id) ON DELETE CASCADE,
  granted_by TEXT NOT NULL,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  revoked_at TEXT,
  CHECK (length(granted_by) BETWEEN 8 AND 100)
);

CREATE TABLE IF NOT EXISTS pp_moderator_sessions (
  token_hash TEXT PRIMARY KEY CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^0-9a-f]*'),
  user_id TEXT NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  mfa_verified_at TEXT NOT NULL,
  revoked_at TEXT,
  created_ip_hash TEXT,
  user_agent_hash TEXT,
  CHECK (length(token_hash) = 64),
  CHECK (julianday(expires_at) > julianday(created_at)),
  CHECK (julianday(mfa_verified_at) <= julianday(created_at))
);

CREATE INDEX IF NOT EXISTS idx_pp_moderator_sessions_user_expiry
  ON pp_moderator_sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_pp_moderator_sessions_expiry
  ON pp_moderator_sessions(expires_at);

-- No raw session token, password, MFA secret, email, or request body is stored here.
