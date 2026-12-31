import { createDomainControlChallenge } from "./publisher-domain-challenge.mjs";
import { createD1DomainChallengeStore } from "./publisher-domain-challenge-d1.mjs";

/**
 * Staging-gated moderator operation. It never trusts a hostname supplied by
 * the browser: the hostname is loaded from the candidate record in the
 * dedicated challenge database. This creates a challenge only; it does not
 * verify domain control or approve a publisher/listing.
 */
export async function createCandidateDomainChallenge({
  db, candidateId, enabled, now = Date.now(), cryptoProvider = globalThis.crypto
} = {}) {
  if (enabled !== true) return { ok: false, status: 404, error: "feature_disabled" };
  if (!db || typeof db.prepare !== "function") return { ok: false, status: 503, error: "staging_database_unavailable" };
  if (typeof candidateId !== "string" || !/^[a-z0-9_-]{8,100}$/i.test(candidateId)) {
    return { ok: false, status: 400, error: "invalid_candidate_id" };
  }

  const candidate = await db.prepare(
    "SELECT prospect_id, website_host FROM pp_prospect_candidates WHERE prospect_id = ? LIMIT 1"
  ).bind(candidateId).first();
  if (!candidate) return { ok: false, status: 404, error: "candidate_not_found" };

  const store = createD1DomainChallengeStore(db);
  const challenge = await createDomainControlChallenge({
    candidateId: candidate.prospect_id,
    hostname: candidate.website_host,
    store,
    now,
    cryptoProvider,
    ttlSeconds: 900
  });
  return { ok: true, status: 201, challenge };
}
