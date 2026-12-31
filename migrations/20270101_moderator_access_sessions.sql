-- Moderator access grants and MFA-verified browser sessions.
-- Additive only: creates empty authorization tables; it grants no user moderator access.
-- A grant must be explicitly provisioned by a separately authorized operator and audited.

CREATE TABLE IF NOT EXISTS pp_moderator_access (
  user_id TEXT PRIMARY KEY NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  granted_by TEXT NOT NULL,
  grant_reason TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pp_moderator_access_active
  ON pp_moderator_access(user_id, revoked_at);

CREATE TABLE IF NOT EXISTS pp_moderator_sessions (
  token_hash TEXT PRIMARY KEY NOT NULL
    CHECK (length(token_hash) = 64 AND token_hash NOT GLOB '*[^a-f0-9]*'),
  user_id TEXT NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at TEXT NOT NULL,
  mfa_verified_at TEXT NOT NULL,
  revoked_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pp_moderator_sessions_user_expiry
  ON pp_moderator_sessions(user_id, expires_at);
CREATE INDEX IF NOT EXISTS idx_pp_moderator_sessions_active
  ON pp_moderator_sessions(token_hash, expires_at)
  WHERE revoked_at IS NULL;
