import { evaluatePublisherProvenance } from "./publisher-provenance-gate.mjs";

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; }
  catch { return false; }
}

/**
 * Bridges extractor output to provenance review without promoting inventory.
 * This is an offline policy adapter, not a production ingestion path.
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

  if (provenance.status !== "human_review_required") {
    return {
      publisherReviewStatus: provenance.status,
      inventoryStatus: "candidate_only",
      eligibleForPublisherReview: false,
      eligibleForInventoryApproval: false,
      reasons: provenance.reasons
    };
  }

  return {
    publisherReviewStatus: "human_review_required",
    inventoryStatus: "candidate_only",
    eligibleForPublisherReview: true,
    eligibleForInventoryApproval: false,
    reasons: [
      "independent_provenance_evidence_requires_human_review",
      "advertising_inventory_remains_candidate_only"
    ]
  };
}
