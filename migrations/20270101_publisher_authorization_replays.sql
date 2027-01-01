-- Additive, dormant replay-protection schema for signed publisher authorizations.
-- Do NOT apply to remote D1 without a separate explicit approval.
-- Keep only candidate ID and document digest; never store document bytes or signer PII.
-- Rows are intentionally retained after expiry to prevent reuse of the same authorization.
CREATE TABLE IF NOT EXISTS pp_publisher_authorization_replays (
  candidate_id TEXT NOT NULL
    CHECK(length(candidate_id) BETWEEN 8 AND 100),
  document_digest TEXT NOT NULL
    CHECK(length(document_digest) = 64 AND document_digest NOT GLOB '*[^a-f0-9]*'),
  authorization_expires_at INTEGER NOT NULL
    CHECK(authorization_expires_at > 0),
  claimed_at INTEGER NOT NULL
    CHECK(claimed_at >= 0),
  PRIMARY KEY (candidate_id, document_digest)
) WITHOUT ROWID;
