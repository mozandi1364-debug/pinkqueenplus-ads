import { verifyOfficialRegistryEvidence } from "./publisher-registry-evidence-verifier.mjs";
import { verifyDomainControlChallenge } from "./publisher-domain-challenge.mjs";

function fail(reason, registry = null, domain = null) {
  return {
    status: "unverified_publisher_evidence",
    eligibleForHumanReview: false,
    eligibleForInventoryApproval: false,
    reason,
    ...(registry ? { registry } : {}),
    ...(domain ? { domain } : {})
  };
}

/**
 * Server-only composition boundary.
 *
 * candidateStore, challengeStore, registrySource, parser, and URL builder
 * MUST be supplied by trusted server configuration. Never expose these
 * dependencies or accept evidence flags from a browser/client request.
 * The candidate is loaded by ID from the server-side store; hostname,
 * legal name, and registration ID are never accepted as request fields.
 */
export async function verifyPublisherEvidenceForHumanReview({
  candidateId, challengeId, candidateStore, challengeStore,
  registrySource, registryRecordUrlForCandidate, parseRegistryRecord,
  proofResolver, fetchImpl = globalThis.fetch, now = Date.now()
} = {}) {
  if (typeof candidateId !== "string" || !/^[a-z0-9_-]{8,100}$/i.test(candidateId) ||
      typeof challengeId !== "string" || !/^[a-f0-9]{32}$/.test(challengeId)) {
    return fail("invalid_candidate_or_challenge_reference");
  }
  if (!candidateStore || typeof candidateStore.getById !== "function" ||
      !challengeStore || typeof challengeStore.get !== "function" ||
      typeof challengeStore.consume !== "function" ||
      typeof registryRecordUrlForCandidate !== "function" ||
      typeof parseRegistryRecord !== "function" ||
      typeof proofResolver !== "function") {
    return fail("trusted_server_dependencies_missing");
  }

  let candidate;
  try { candidate = await candidateStore.getById(candidateId); }
  catch { return fail("candidate_store_unavailable"); }
  if (!candidate || candidate.candidateId !== candidateId) return fail("candidate_not_found");
  if (typeof candidate.hostname !== "string" ||
      typeof candidate.legalName !== "string" ||
      typeof candidate.registrationId !== "string") return fail("candidate_identity_incomplete");

  let recordUrl;
  try { recordUrl = await registryRecordUrlForCandidate(candidate); }
  catch { return fail("registry_record_url_unavailable"); }
  const registry = await verifyOfficialRegistryEvidence({
    candidate, source: registrySource, recordUrl, parseRecord: parseRegistryRecord,
    fetchImpl, now
  });
  if (registry.eligibleForHumanReview !== true ||
      registry.eligibleForInventoryApproval !== false ||
      registry.status !== "official_record_match_pending_human_review") {
    return fail(registry.reason || "official_registry_match_required", registry);
  }

  const domain = await verifyDomainControlChallenge({
    challengeId, candidateId, hostname: candidate.hostname,
    store: challengeStore, proofResolver, now
  });
  if (domain.verified !== true || domain.candidateId !== candidateId ||
      domain.hostname !== candidate.hostname) {
    return {
      status: "registry_identity_evidenced",
      eligibleForHumanReview: false,
      eligibleForInventoryApproval: false,
      reason: domain.reason || "domain_challenge_binding_mismatch",
      registry,
      domain
    };
  }

  return {
    status: "human_review_required",
    eligibleForHumanReview: true,
    eligibleForInventoryApproval: false,
    candidateId,
    evidence: {
      registry: registry.evidence,
      domain: {
        challengeId: domain.challengeId,
        hostname: domain.hostname,
        method: domain.method,
        verifiedAt: new Date(domain.verifiedAt).toISOString()
      }
    },
    approval: "human_approval_required",
    limitations: [
      "The registry check establishes only the legal-entity identity and status fields published by the configured official source.",
      "The DNS challenge establishes control of the hostname by the challenge respondent, not that the legal entity owns, operates, or authorizes that hostname.",
      "The combined checks do not establish the legal entity's relationship to the hostname, signatory authority, consent to advertising, audience metrics, or free inventory.",
      "Human review must obtain independent entity-to-domain and contracting-authority evidence; publisher and inventory approval remain false."
    ]
  };
}
