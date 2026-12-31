import { evaluatePublisherProvenance } from "./publisher-provenance-gate.mjs";

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; }
  catch { return false; }
}

/**
 * Offline diagnostic adapter only.
 *
 * The evidence fields are caller-supplied assertions. This module has no
 * authenticated verifier or cryptographic trust boundary, so even a positive
 * provenance evaluation must never authorize a human-review queue entry.
 * Inventory always remains candidate_only.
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

  const provenance = evaluatePublisherProvenance({
    homepageUrl,
    evidence: provenanceEvidence,
    now
  });

  return {
    publisherReviewStatus: provenance.status === "human_review_required"
      ? "verification_pending"
      : provenance.status,
    inventoryStatus: "candidate_only",
    eligibleForPublisherReview: false,
    eligibleForInventoryApproval: false,
    reasons: provenance.status === "human_review_required"
      ? ["provenance_assertions_not_authenticated_by_trusted_verifier"]
      : provenance.reasons
  };
}
