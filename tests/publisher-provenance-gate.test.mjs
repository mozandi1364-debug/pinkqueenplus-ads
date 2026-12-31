import test from "node:test";
import assert from "node:assert/strict";
import { evaluatePublisherProvenance } from "../outreach/publisher-provenance-gate.mjs";

const now = Date.parse("2026-12-31T12:00:00.000Z");
const control = {
  kind: "domain_control", url: "https://publisher.example/.well-known/publisher-proof",
  observedAt: "2026-12-30T12:00:00.000Z", excerpt: "Control challenge observed",
  verification: { method: "dns_txt", verified: true }
};
const relationship = {
  kind: "official_relationship", url: "https://registry.example/entities/123",
  observedAt: "2026-12-30T12:00:00.000Z", excerpt: "Registry identifies operator",
  sourceClass: "official_registry_or_authority", independent: true, entityMatch: true
};
const base = { homepageUrl: "https://publisher.example/", claimedRelationship: "first_party", now };

test("caller first_party claim alone is never proof", () => {
  assert.equal(evaluatePublisherProvenance(base).status, "unverified_claim");
});
test("third-party directory listing cannot corroborate ownership", () => {
  const result = evaluatePublisherProvenance({ ...base, evidence: [{
    kind: "directory_listing", url: "https://directory.example/p",
    observedAt: "2026-12-30T12:00:00Z", excerpt: "Listed"
  }] });
  assert.equal(result.status, "unverified_claim");
  assert.equal(result.eligibleForHumanReview, false);
});
test("domain control assertion alone is insufficient", () => {
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [control] }).status, "unverified_claim");
});
test("complete-looking caller assertions remain untrusted and cannot authorize review", () => {
  const result = evaluatePublisherProvenance({ ...base, evidence: [control, relationship] });
  assert.equal(result.status, "untrusted_evidence_assertions");
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.nextRequiredBoundary, "trusted_verifier_must_independently_validate_domain_challenge_and_official_source");
});
test("same-origin page cannot serve as independent relationship evidence", () => {
  const same = { ...relationship, url: "https://publisher.example/about" };
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [control, same] }).status, "unverified_claim");
});
test("unverified domain challenge fails closed", () => {
  const unverified = { ...control, verification: { method: "dns_txt", verified: false } };
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [unverified, relationship] }).status, "unverified_claim");
});
test("stale evidence fails closed", () => {
  const stale = { ...control, observedAt: "2026-01-01T00:00:00Z" };
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [stale, relationship] }).status, "unverified_claim");
});
test("future-dated evidence fails closed", () => {
  const future = { ...control, observedAt: "2027-01-01T00:00:00Z" };
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [future, relationship] }).status, "unverified_claim");
});
test("malformed evidence and invalid homepage fail closed", () => {
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [{ ...control, url: "javascript:alert(1)" }, relationship] }).status, "unverified_claim");
  assert.equal(evaluatePublisherProvenance({ homepageUrl: "not a url", evidence: [control, relationship], now }).status, "unverified_claim");
});
test("unrelated legal entity cannot corroborate the publisher", () => {
  const mismatch = { ...relationship, entityMatch: false };
  assert.equal(evaluatePublisherProvenance({ ...base, evidence: [control, mismatch] }).status, "unverified_claim");
});
