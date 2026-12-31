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

import { verifyDomainControlChallenge } from "./publisher-domain-challenge.mjs";
import { resolveDomainTxtProof } from "./publisher-domain-proof-resolver.mjs";

/**
 * Verify an existing challenge against DNS TXT. Candidate hostname is always
 * reloaded from D1; the browser cannot select a hostname or proof resolver.
 * Successful verification proves DNS control only, never publisher approval.
 */
export async function verifyCandidateDomainChallenge({
  db, candidateId, challengeId, enabled, now = Date.now(),
  proofResolver = resolveDomainTxtProof, cryptoProvider = globalThis.crypto
} = {}) {
  if (enabled !== true) return { ok: false, status: 404, error: "feature_disabled" };
  if (!db || typeof db.prepare !== "function") return { ok: false, status: 503, error: "staging_database_unavailable" };
  if (typeof candidateId !== "string" || !/^[a-z0-9_-]{8,100}$/i.test(candidateId) ||
      typeof challengeId !== "string" || !/^[a-f0-9]{32}$/.test(challengeId)) {
    return { ok: false, status: 400, error: "invalid_challenge_reference" };
  }
  const candidate = await db.prepare(
    "SELECT prospect_id, website_host FROM pp_prospect_candidates WHERE prospect_id = ? LIMIT 1"
  ).bind(candidateId).first();
  if (!candidate) return { ok: false, status: 404, error: "candidate_not_found" };
  const store = createD1DomainChallengeStore(db);
  const result = await verifyDomainControlChallenge({
    challengeId, candidateId: candidate.prospect_id, hostname: candidate.website_host,
    store, proofResolver, now, cryptoProvider
  });
  if (!result.verified) return { ok: false, status: 409, error: result.reason };
  return { ok: true, status: 200, verification: result };
}

/**
 * Resolve the challenge database only in explicitly enabled test/staging
 * environments. Production remains disabled unless a dedicated challenge
 * test flag and isolated binding are both supplied.
 */
export function getPublisherDomainChallengeDb(env = {}) {
  if (env.STAGING_TEST_MODE === "true" && env.DB && typeof env.DB.prepare === "function") {
    return env.DB;
  }
  if (env.PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE === "enabled" &&
      env.PUBLISHER_DOMAIN_CHALLENGE_DB &&
      typeof env.PUBLISHER_DOMAIN_CHALLENGE_DB.prepare === "function") {
    return env.PUBLISHER_DOMAIN_CHALLENGE_DB;
  }
  return null;
}
