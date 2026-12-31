import test from "node:test";
import assert from "node:assert/strict";
import {
  importVerifierHmacKey, issueVerifierAttestation, verifyVerifierAttestation
} from "../outreach/publisher-verifier-attestation.mjs";

const cryptoProvider = globalThis.crypto;
const now = Date.parse("2026-12-31T20:00:00.000Z");
const secret = "test-only-secret-with-at-least-32-bytes-123456";
const payload = {
  candidateId: "candidate-123", hostname: "Publisher.Example.",
  challengeId: "challenge-123", authorityRecordId: "registry-record-9",
  evidenceDigest: "sha256:0123456789abcdef"
};
const base = { issuer: "pinkqueenplus-verifier-test", audience: "publisher-review-test", now, jti: "jti-test-1", cryptoProvider };

async function setup() {
  return importVerifierHmacKey(secret, cryptoProvider);
}
test("issues and verifies a server HMAC attestation with candidate binding", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const seen = new Set();
  const result = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, cryptoProvider,
    consumeJti: async id => { if (seen.has(id)) return false; seen.add(id); return true; }
  });
  assert.equal(result.valid, true);
  assert.equal(result.claims.hostname, "publisher.example");
});
test("rejects modified token signatures", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const parts = token.split(".");
  const signature = parts[2];
  const first = signature[0];
  parts[2] = (first === "A" ? "B" : "A") + signature.slice(1);
  const changed = parts.join(".");
  const result = await verifyVerifierAttestation(changed, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, consumeJti: async () => true, cryptoProvider
  });
  assert.equal(result.valid, false);
});
test("rejects issuer and audience mismatch", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const result = await verifyVerifierAttestation(token, {
    key, issuer: "other-issuer", audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, consumeJti: async () => true, cryptoProvider
  });
  assert.equal(result.reason, "issuer_or_audience_mismatch");
});
test("rejects candidate or hostname substitution", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const result = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: "other-candidate",
    hostname: "publisher.example", now, consumeJti: async () => true, cryptoProvider
  });
  assert.equal(result.reason, "candidate_binding_mismatch");
});
test("rejects expired tokens", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key, now: now - 600_000, ttlSeconds: 300 });
  const result = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, consumeJti: async () => true, cryptoProvider
  });
  assert.equal(result.reason, "token_expired_or_invalid_time");
});
test("rejects replayed token IDs and unavailable replay store", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const rejected = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, consumeJti: async () => false, cryptoProvider
  });
  assert.equal(rejected.reason, "replay_or_jti_store_unavailable");
  const unavailable = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now, cryptoProvider
  });
  assert.equal(unavailable.reason, "verification_dependencies_missing");
});
test("rejects weak signing secrets and malformed hostnames", async () => {
  await assert.rejects(() => importVerifierHmacKey("short", cryptoProvider));
  const key = await setup();
  await assert.rejects(() => issueVerifierAttestation({ ...payload, hostname: "127.0.0.1" }, { ...base, key }));
});
test("requires a bounded attestation lifetime", async () => {
  const key = await setup();
  await assert.rejects(() => issueVerifierAttestation(payload, { ...base, key, ttlSeconds: 3600 }));
});

test("rejects invalid verifier clock input", async () => {
  const key = await setup();
  const token = await issueVerifierAttestation(payload, { ...base, key });
  const result = await verifyVerifierAttestation(token, {
    key, issuer: base.issuer, audience: base.audience, candidateId: payload.candidateId,
    hostname: "publisher.example", now: Number.NaN, consumeJti: async () => true, cryptoProvider
  });
  assert.equal(result.valid, false);
});
