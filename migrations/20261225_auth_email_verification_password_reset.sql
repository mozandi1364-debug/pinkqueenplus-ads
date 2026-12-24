-- Transactional account email verification and password reset.
-- Additive: existing marketplace records are preserved.
ALTER TABLE pp_users ADD COLUMN email_verified_at TEXT;

CREATE TABLE IF NOT EXISTS pp_auth_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES pp_users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify_email','password_reset')),
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_pp_auth_tokens_user_purpose
  ON pp_auth_tokens(user_id,purpose,created_at);
CREATE INDEX IF NOT EXISTS idx_pp_auth_tokens_expiry
  ON pp_auth_tokens(expires_at);
