import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePublisherCandidate } from "../outreach/publisher-candidate-review-bridge.mjs";

const now = Date.parse("2026-12-31T12:00:00.000Z");
const extractedEvidence = {
  sourceUrl: "https://publisher.example/media-kit",
  observedAt: "2026-12-30T12:00:00.000Z",
  evidenceClass: "advertising_inventory_candidate",
  status: "candidate_only",
  excerpt: "Newsletter sponsorship available"
};
const control = {
  kind: "domain_control",
  url: "https://publisher.example/.well-known/proof",
  observedAt: "2026-12-30T12:00:00.000Z",
  excerpt: "Domain challenge verified",
  verification: { method: "well_known_file", verified: true }
};
const relationship = {
  kind: "official_relationship",
  url: "https://registry.example/operators/123",
  observedAt: "2026-12-30T12:00:00.000Z",
  excerpt: "Official registry identifies operator",
  sourceClass: "official_registry_or_authority",
  independent: true,
  entityMatch: true
};
const base = {
  extractedEvidence,
  homepageUrl: "https://publisher.example/",
  provenanceEvidence: [control, relationship],
  now
};

test("caller-supplied positive assertions cannot authorize publisher review", () => {
  const result = evaluatePublisherCandidate(base);
  assert.equal(result.publisherReviewStatus, "verification_pending");
  assert.equal(result.inventoryStatus, "candidate_only");
  assert.equal(result.eligibleForPublisherReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.ok(result.reasons.includes("provenance_assertions_not_authenticated_by_trusted_verifier"));
});

test("extractor output alone cannot pass provenance review", () => {
  const result = evaluatePublisherCandidate({ ...base, provenanceEvidence: [] });
  assert.equal(result.publisherReviewStatus, "unverified_claim");
  assert.equal(result.eligibleForPublisherReview, false);
  assert.equal(result.inventoryStatus, "candidate_only");
});

test("identity-only evidence cannot become advertising inventory", () => {
  const result = evaluatePublisherCandidate({
    ...base,
    extractedEvidence: { ...extractedEvidence, evidenceClass: "publisher_identity_candidate" }
  });
  assert.equal(result.inventoryStatus, "candidate_only");
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.eligibleForPublisherReview, false);
});

test("third-party or mismatched extractor source fails closed", () => {
  const result = evaluatePublisherCandidate({
    ...base,
    extractedEvidence: { ...extractedEvidence, sourceUrl: "https://directory.example/p" }
  });
  assert.equal(result.publisherReviewStatus, "unverified_claim");
  assert.equal(result.eligibleForPublisherReview, false);
});

test("missing or non-candidate extractor result fails closed", () => {
  const result = evaluatePublisherCandidate({ ...base, extractedEvidence: null });
  assert.equal(result.publisherReviewStatus, "unverified_claim");
  assert.equal(result.inventoryStatus, "candidate_only");
});

test("stale or unverified provenance cannot reach human review", () => {
  const result = evaluatePublisherCandidate({
    ...base,
    provenanceEvidence: [{ ...control, observedAt: "2026-01-01T00:00:00Z" }, relationship]
  });
  assert.equal(result.eligibleForPublisherReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
});
