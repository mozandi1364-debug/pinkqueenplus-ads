import { evaluatePublisherProvenance } from "./publisher-provenance-gate.mjs";

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; }
  catch { return false; }
}

/**
 * Offline diagnostic adapter only. No input is authenticated here.
 * It can never enqueue a publisher for human review or approve inventory.
 */
export function evaluatePublisherCandidate({
  extractedEvidence,
  homepageUrl,
  provenanceEvidence = [],
  now
} = {}) {
  const fail = (reason) => ({
    publisherReviewStatus: "unverified_claim",
    inventoryStatus: "candidate_only",
    eligibleForPublisherReview: false,
    eligibleForInventoryApproval: false,
    reasons: [reason]
  });

  if (!extractedEvidence || extractedEvidence.status !== "candidate_only") {
    return fail("extractor_result_missing_or_not_candidate_only");
  }
  if (!sameOrigin(extractedEvidence.sourceUrl, homepageUrl)) {
    return fail("extractor_source_homepage_origin_mismatch");
  }

  const provenance = evaluatePublisherProvenance({ homepageUrl, evidence: provenanceEvidence, now });
  const shapeComplete = provenance.status === "untrusted_evidence_assertions";

  return {
    publisherReviewStatus: shapeComplete ? "verification_pending" : provenance.status,
    inventoryStatus: "candidate_only",
    eligibleForPublisherReview: false,
    eligibleForInventoryApproval: false,
    reasons: shapeComplete
      ? ["provenance_assertions_not_authenticated_by_trusted_verifier"]
      : provenance.reasons
  };
}
