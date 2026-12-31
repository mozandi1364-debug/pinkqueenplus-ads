-- Prepared only: do not apply to production without explicit approval.
CREATE TABLE IF NOT EXISTS pp_publisher_domain_challenges (
  challenge_id TEXT PRIMARY KEY NOT NULL,
  candidate_id TEXT NOT NULL,
  hostname TEXT NOT NULL,
  nonce_digest TEXT NOT NULL
    CHECK (length(nonce_digest) = 64 AND nonce_digest NOT GLOB '*[^a-f0-9]*'),
  expires_at INTEGER NOT NULL CHECK (expires_at > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_pp_publisher_domain_challenges_expiry
  ON pp_publisher_domain_challenges (expires_at);
