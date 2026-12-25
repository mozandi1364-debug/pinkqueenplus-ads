-- TOTP MFA storage. Additive only; existing accounts and sessions are preserved.
-- The Worker must encrypt pending/active TOTP secrets with MFA_ENCRYPTION_KEY.
CREATE TABLE IF NOT EXISTS pp_user_mfa (
  user_id TEXT PRIMARY KEY REFERENCES pp_users(id) ON DELETE CASCADE,
  pending_secret_ciphertext TEXT,
  secret_ciphertext TEXT,
  enabled_at TEXT,
  last_counter INTEGER NOT NULL DEFAULT -1,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((enabled_at IS NULL AND secret_ciphertext IS NULL) OR
         (enabled_at IS NOT NULL AND secret_ciphertext IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS pp_mfa_challenges (
  challenge_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_mfa_challenges_user_expiry
  ON pp_mfa_challenges(user_id, expires_at);

CREATE TABLE IF NOT EXISTS pp_mfa_recovery_codes (
  code_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_mfa_recovery_user
  ON pp_mfa_recovery_codes(user_id, used_at);
