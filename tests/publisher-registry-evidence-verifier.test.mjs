import test from "node:test";
import assert from "node:assert/strict";
import { verifyOfficialRegistryEvidence } from "../outreach/publisher-registry-evidence-verifier.mjs";

const now = Date.parse("2027-01-01T12:00:00.000Z");
const source = Object.freeze({
  id: "test-registry",
  origin: "https://registry.example",
  pathPrefix: "/api/companies/",
  allowedContentTypes: ["application/json"],
  maxBytes: 16_384,
  activeStatuses: ["ACTIVE"]
});
const candidate = Object.freeze({
  candidateId: "publisher-1",
  hostname: "news.publisher.example",
  legalName: "Example Media Limited",
  registrationId: "REG-123"
});
const record = Object.freeze({
  registrationId: "REG-123",
  legalName: "Example Media Limited",
  status: "ACTIVE",
  websiteDomains: ["publisher.example"],
  recordUpdatedAt: "2026-12-15T00:00:00.000Z"
});
function response(body = record, options = {}) {
  const json = JSON.stringify(body);
  return new Response(json, {
    status: options.status ?? 200,
    headers: {
      "content-type": options.contentType ?? "application/json",
      "content-length": String(options.length ?? new TextEncoder().encode(json).length)
    }
  });
}
const parseRecord = payload => payload;

test("accepts an active official record only when entity ID, legal name and domain all match", async () => {
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => response(), parseRecord, now
  });
  assert.equal(result.status, "official_record_match_pending_human_review");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.registrationId, "REG123");
});

test("rejects registry URLs outside the configured official origin and path", async () => {
  for (const recordUrl of [
    "https://attacker.example/api/companies/REG-123",
    "https://registry.example.evil.test/api/companies/REG-123",
    "https://registry.example/other/REG-123",
    "http://registry.example/api/companies/REG-123",
    "https://user:pass@registry.example/api/companies/REG-123"
  ]) {
    const result = await verifyOfficialRegistryEvidence({
      candidate, source, recordUrl, fetchImpl: async () => response(), parseRecord, now
    });
    assert.equal(result.eligibleForHumanReview, false, recordUrl);
  }
});

test("does not follow redirects from an official registry endpoint", async () => {
  let redirectMode;
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async (_url, init) => {
      redirectMode = init.redirect;
      return new Response("", { status: 302, headers: { location: "https://attacker.example/record" } });
    }, parseRecord, now
  });
  assert.equal(redirectMode, "error");
  assert.equal(result.eligibleForHumanReview, false);
});

test("fails closed on non-200 responses and non-JSON content", async () => {
  for (const fetchImpl of [
    async () => response(record, { status: 503 }),
    async () => response(record, { contentType: "text/html" })
  ]) {
    const result = await verifyOfficialRegistryEvidence({
      candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
      fetchImpl, parseRecord, now
    });
    assert.equal(result.eligibleForHumanReview, false);
  }
});

test("rejects oversized registry responses before parsing", async () => {
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => response(record, { length: 20_000 }), parseRecord, now
  });
  assert.equal(result.reason, "registry_response_too_large");
});

test("bounds streamed response bodies even when content-length is missing", async () => {
  const oversized = new Response("x".repeat(20_000), { headers: { "content-type": "application/json" } });
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => oversized, parseRecord, now
  });
  assert.equal(result.reason, "registry_response_too_large");
});

test("rejects inactive, stale, or future-dated official records", async () => {
  const cases = [
    { ...record, status: "DISSOLVED" },
    { ...record, recordUpdatedAt: "2026-01-01T00:00:00.000Z" },
    { ...record, recordUpdatedAt: "2027-01-02T00:00:00.000Z" }
  ];
  for (const item of cases) {
    const result = await verifyOfficialRegistryEvidence({
      candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
      fetchImpl: async () => response(item), parseRecord, now
    });
    assert.equal(result.eligibleForHumanReview, false);
  }
});

test("rejects registration ID and exact legal-name mismatches", async () => {
  for (const item of [
    { ...record, registrationId: "REG-999" },
    { ...record, legalName: "Example Media Holdings Limited" }
  ]) {
    const result = await verifyOfficialRegistryEvidence({
      candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
      fetchImpl: async () => response(item), parseRecord, now
    });
    assert.equal(result.eligibleForHumanReview, false);
  }
});

test("accepts an official entity identity match without claiming the registry links the entity to the domain", async () => {
  const { websiteDomains: _ignored, ...entityOnlyRecord } = record;
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => response(entityOnlyRecord),
    parseRecord, now
  });
  assert.equal(result.status, "official_record_match_pending_human_review");
  assert.equal(result.eligibleForHumanReview, true);
  assert.equal(result.eligibleForInventoryApproval, false);
  assert.equal(result.evidence.registrationId, "REG123");
  assert.ok(result.limitations.some(item => item.toLowerCase().includes("domain")));
});

test("rejects malformed records and missing trusted fetch dependencies", async () => {
  const malformed = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => response("not-an-object"), parseRecord, now
  });
  const missing = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    parseRecord, now
  });
  assert.equal(malformed.eligibleForHumanReview, false);
  assert.equal(missing.eligibleForHumanReview, false);
});

test("records source and observation metadata but never approves inventory", async () => {
  const result = await verifyOfficialRegistryEvidence({
    candidate, source, recordUrl: "https://registry.example/api/companies/REG-123",
    fetchImpl: async () => response(), parseRecord, now
  });
  assert.equal(result.evidence.sourceId, "test-registry");
  assert.equal(result.evidence.observedAt, new Date(now).toISOString());
  assert.equal(result.evidence.recordUrl, "https://registry.example/api/companies/REG-123");
  assert.match(result.evidence.evidenceSha256, /^[a-f0-9]{64}$/);
  assert.equal(result.eligibleForInventoryApproval, false);
});

test("requires a path-segment boundary in trusted registry endpoint prefixes", async () => {
  const unsafeSource = { ...source, pathPrefix: "/api/companies" };
  const result = await verifyOfficialRegistryEvidence({
    candidate, source: unsafeSource, recordUrl: "https://registry.example/api/companies-evil/REG-123",
    fetchImpl: async () => response(), parseRecord, now
  });
  assert.equal(result.eligibleForHumanReview, false);
  assert.equal(result.reason, "invalid_registry_path_prefix");
});
