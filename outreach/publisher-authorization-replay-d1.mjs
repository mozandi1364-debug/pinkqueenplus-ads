const TABLE = "pp_publisher_authorization_replays";

function validClaim(input) {
  return input && typeof input.candidateId === "string" &&
    /^[a-z0-9_-]{8,100}$/i.test(input.candidateId) &&
    typeof input.documentDigest === "string" &&
    /^[a-f0-9]{64}$/.test(input.documentDigest) &&
    Number.isSafeInteger(input.expiresAt) && Number.isSafeInteger(input.now) &&
    input.now >= 0 && input.expiresAt > input.now;
}

/**
 * Creates a replay store backed by Cloudflare D1.
 *
 * Atomicity comes from the database primary key (candidate_id, document_digest)
 * and a single INSERT ... ON CONFLICT DO NOTHING statement. D1 serializes the
 * uniqueness decision across concurrent Worker instances. Rows are deliberately
 * retained after expiry: the verifier rejects expired documents before claiming,
 * while retaining the digest prevents a later replay of the same authorization.
 *
 * This adapter performs no migration and no remote database operation until
 * claimOnce is called. The migration must be reviewed and applied separately.
 */
export function createD1AuthorizationReplayStore(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("d1_database_required");

  return Object.freeze({
    async claimOnce(input) {
      if (!validClaim(input)) throw new Error("invalid_replay_claim");
      const result = await db.prepare(
        `INSERT INTO ${TABLE}
          (candidate_id, document_digest, authorization_expires_at, claimed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(candidate_id, document_digest) DO NOTHING`
      ).bind(
        input.candidateId,
        input.documentDigest,
        input.expiresAt,
        input.now
      ).run();

      const changes = result?.meta?.changes;
      if (changes === 1) return true;
      if (changes === 0) return false;
      throw new Error("d1_replay_claim_result_unavailable");
    }
  });
}
