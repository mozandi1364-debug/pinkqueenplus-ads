/**
 * Cloudflare D1 adapter for the domain-challenge store contract.
 * This is an injectable adapter only; importing it performs no database access.
 * The migration is intentionally not applied to any database by this PR.
 */
export function createD1DomainChallengeStore(db) {
  if (!db || typeof db.prepare !== "function") throw new Error("d1_binding_required");
  return Object.freeze({
    async put(record) {
      await db.prepare(
        "INSERT INTO pp_publisher_domain_challenges (challenge_id, candidate_id, hostname, nonce_digest, expires_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(record.challengeId, record.candidateId, record.hostname, record.nonceDigest, record.expiresAt).run();
    },
    async get(challengeId) {
      const result = await db.prepare(
        "SELECT challenge_id, candidate_id, hostname, nonce_digest, expires_at FROM pp_publisher_domain_challenges WHERE challenge_id = ? LIMIT 1"
      ).bind(challengeId).first();
      if (!result) return null;
      return {
        challengeId: result.challenge_id,
        candidateId: result.candidate_id,
        hostname: result.hostname,
        nonceDigest: result.nonce_digest,
        expiresAt: result.expires_at
      };
    },
    async consume(challengeId, nonceDigest, now) {
      const result = await db.prepare(
        "DELETE FROM pp_publisher_domain_challenges WHERE challenge_id = ? AND nonce_digest = ? AND expires_at > ? RETURNING challenge_id"
      ).bind(challengeId, nonceDigest, now).first();
      return Boolean(result?.challenge_id);
    }
  });
}
