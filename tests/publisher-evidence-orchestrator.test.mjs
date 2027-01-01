import test from "node:test";
import assert from "node:assert/strict";
import { verifyPublisherEvidenceForHumanReview } from "../outreach/publisher-evidence-orchestrator.mjs";

const now = Date.parse("2027-01-01T12:00:00.000Z");
const candidate = Object.freeze({
  candidateId: "candidate_12345678",
  hostname: "publisher.example",
  legalName: "Publisher Example Ltd",
  registrationId: "REG-123"
});
const registryEvidence = {
  status: "official_record_match_pending_human_review",
  eligibleForHumanReview: true,
  eligibleForInventoryApproval: false,
  evidence: { evidenceType: "official_registry_record", sourceId: "registry-test" }
};
const domainEvidence = {
  ok: true,
  status: 200,
  verification: { verified: true, method: "dns_txt", candidateId: candidate.candidateId, hostname: candidate.hostname }
};
const deps = () => ({
  candidateId: candidate.candidateId,
  challengeId: "a".repeat(32),
  candidateStore: { getById: async id => id === candidate.candidateId ? candidate : null },
  registrySource: { id: "registry-test" },
  registryRecordUrlForCandidate: async () => "https://registry.example/api/companies/REG-123",
  parseRegistryRecord: async () => ({}),
  verifyRegistryEvidence: async () => registryEvidence,
  verifyDomainChallenge: async () => domainEvidence,
  now
});

test("only server-loaded candidate plus both live verifier results can enter human review", async () => {
  const result = await verifyPublisherEvidenceForHumanReview(deps());
  assert.equal(result.status, "human_review_required");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.registry.sourceId, "registry-test");
  assert.equal(result.evidence.domain.method, "dns_txt");
});

test("caller-supplied evidence flags cannot substitute for verifier results", async () => {
  const input = {
    ...deps(),
    evidence: [
      { kind: "domain_control", verification: { verified: true, method: "dns_txt" } },
      { kind: "official_relationship", independent: true, entityMatch: true }
    ],
    verification: { verified: true, independent: true, entityMatch: true }
  };
  delete input.verifyRegistryEvidence;
  delete input.verifyDomainChallenge;
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.status, "unverified_publisher_evidence");
});

test("registry mismatch blocks review even if domain control succeeds", async () => {
  const input = { ...deps(), verifyRegistryEvidence: async () => ({
    status: "unverified_registry_evidence",
    eligibleForHumanReview: false,
    eligibleForInventoryApproval: false,
    reason: "registry_legal_name_mismatch"
  }) };
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "registry_legal_name_mismatch");
});

test("domain challenge failure blocks review even if official registry matches", async () => {
  const input = { ...deps(), verifyDomainChallenge: async () => ({
    ok: false, status: 409, error: "domain_control_proof_mismatch"
  }) };
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.status, "registry_identity_evidenced");
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
});

test("candidate identity must come from the server-side candidate store", async () => {
  const input = { ...deps(), candidateStore: { getById: async () => null } };
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.reason, "candidate_not_found");
  assert.equal(result.eligibleForHumanReview, false);
});

test("domain proof must bind to the exact stored candidate and hostname", async () => {
  const input = { ...deps(), verifyDomainChallenge: async () => ({
    ok: true, status: 200,
    verification: { verified: true, method: "dns_txt", candidateId: candidate.candidateId, hostname: "attacker.example" }
  }) };
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.reason, "domain_challenge_binding_mismatch");
  assert.equal(result.eligibleForHumanReview, false);
});

test("no result from this orchestrator can approve inventory", async () => {
  const result = await verifyPublisherEvidenceForHumanReview(deps());
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.status, "human_review_required");
});
