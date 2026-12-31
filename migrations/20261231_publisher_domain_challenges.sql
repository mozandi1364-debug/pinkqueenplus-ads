-- Prepared only: do not apply to production without explicit approval.
CREATE TABLE IF NOT EXISTS pp_publisher_domain_challenges (
  challenge_id TEXT PRIMARY KEY,
  candidate_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  nonce_digest TEXT NOT NULL CHECK (length(nonce_digest) = 64),
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pp_publisher_domain_challenges_expiry
  ON pp_publisher_domain_challenges (expires_at);
