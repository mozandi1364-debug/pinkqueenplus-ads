import test from "node:test";
import assert from "node:assert/strict";
import { createDomainControlChallenge } from "../outreach/publisher-domain-challenge.mjs";
import { verifyPublisherEvidenceForHumanReview } from "../outreach/publisher-evidence-orchestrator.mjs";

const now = Date.parse("2027-01-01T12:00:00.000Z");
const candidate = Object.freeze({
  candidateId: "candidate_12345678",
  hostname: "publisher.example",
  legalName: "Publisher Example Ltd",
  registrationId: "REG-123"
});
const source = Object.freeze({
  id: "registry-test",
  origin: "https://registry.example",
  pathPrefix: "/api/companies/",
  allowedContentTypes: ["application/json"],
  activeStatuses: ["ACTIVE"],
  maxBytes: 4096
});
const officialRecord = Object.freeze({
  registrationId: "REG123",
  legalName: "Publisher Example Ltd",
  status: "ACTIVE",
  recordUpdatedAt: "2026-12-31T12:00:00.000Z"
});

function createResponse(record = officialRecord) {
  return new Response(JSON.stringify(record), {
    status: 200,
    headers: { "content-type": "application/json" }
  });
}

async function setup(overrides = {}) {
  const records = new Map();
  const challengeStore = {
    async put(record) { records.set(record.challengeId, record); },
    async get(id) { return records.get(id) || null; },
    async consume(id, digest, time) {
      const record = records.get(id);
      if (!record || record.nonceDigest !== digest || record.expiresAt <= time) return false;
      records.delete(id);
      return true;
    }
  };
  const challenge = await createDomainControlChallenge({
    candidateId: candidate.candidateId,
    hostname: candidate.hostname,
    store: challengeStore,
    now
  });
  const input = {
    candidateId: candidate.candidateId,
    challengeId: challenge.challengeId,
    candidateStore: { getById: async id => id === candidate.candidateId ? candidate : null },
    challengeStore,
    registrySource: source,
    registryRecordUrlForCandidate: async () => "https://registry.example/api/companies/REG-123",
    parseRegistryRecord: async payload => payload,
    proofResolver: async () => ({
      hostname: candidate.hostname,
      method: "dns_txt",
      value: challenge.dnsTxt.value
    }),
    fetchImpl: async () => createResponse(),
    now,
    ...overrides
  };
  return { input, challenge, challengeStore };
}

test("only server-loaded candidate plus official registry and live DNS challenge can enter human review", async () => {
  const { input } = await setup();
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.status, "human_review_required");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.registry.sourceId, "registry-test");
  assert.equal(result.evidence.domain.method, "dns_txt");
  assert.ok(result.limitations.some(item => item.toLowerCase().includes("relationship")));
});

test("caller-supplied evidence flags cannot substitute for trusted verifier dependencies", async () => {
  const result = await verifyPublisherEvidenceForHumanReview({
    candidateId: candidate.candidateId,
    challengeId: "a".repeat(32),
    evidence: [
      { kind: "domain_control", verification: { verified: true, method: "dns_txt" } },
      { kind: "official_relationship", independent: true, entityMatch: true }
    ],
    verification: { verified: true, independent: true, entityMatch: true }
  });
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.status, "unverified_publisher_evidence");
  assert.equal(result.reason, "trusted_server_dependencies_missing");
});

test("registry identity mismatch blocks review even if a DNS challenge is available", async () => {
  const { input } = await setup({
    fetchImpl: async () => createResponse({ ...officialRecord, legalName: "Different Company Ltd" })
  });
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "registry_legal_name_mismatch");
});

test("domain challenge failure blocks review even if official registry matches", async () => {
  const { input } = await setup({
    proofResolver: async () => ({
      hostname: candidate.hostname,
      method: "dns_txt",
      value: "pinkqueenplus-verification=" + "f".repeat(64)
    })
  });
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.status, "registry_identity_evidenced");
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
});

test("candidate identity must come from the server-side candidate store", async () => {
  const { input } = await setup({
    candidateStore: { getById: async () => null }
  });
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.reason, "candidate_not_found");
  assert.equal(result.eligibleForHumanReview, false);
});

test("domain proof must bind to the exact hostname loaded from the candidate store", async () => {
  const { input } = await setup({
    candidateStore: { getById: async () => ({
      ...candidate,
      hostname: "attacker.example"
    }) },
    fetchImpl: async () => createResponse({
      ...officialRecord,
      websiteDomains: ["attacker.example"]
    })
  });
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.status, "registry_identity_evidenced");
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.eligibleForInventoryApproval, false);
});

test("challenge cannot be replayed after a successful human-review evidence check", async () => {
  const { input } = await setup();
  const first = await verifyPublisherEvidenceForHumanReview(input);
  const second = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(first.status, "human_review_required");
  assert.equal(second.status, "registry_identity_evidenced");
  assert.equal(second.eligibleForHumanReview, false);
});

test("no result from this orchestrator can approve inventory", async () => {
  const { input } = await setup();
  const result = await verifyPublisherEvidenceForHumanReview(input);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.status, "human_review_required");
});
