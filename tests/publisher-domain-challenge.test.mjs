import test from "node:test";
import assert from "node:assert/strict";
import { createDomainControlChallenge, verifyDomainControlChallenge } from "../outreach/publisher-domain-challenge.mjs";

const now = Date.parse("2026-12-31T20:00:00.000Z");
function memoryStore() {
  const records = new Map();
  return {
    records,
    async put(record) { records.set(record.challengeId, record); },
    async get(id) { return records.get(id) ?? null; },
    async consume(id, nonceDigest) {
      const record = records.get(id);
      if (!record || record.nonceDigest !== nonceDigest) return false;
      records.delete(id);
      return true;
    }
  };
}
async function fixture() {
  const store = memoryStore();
  const challenge = await createDomainControlChallenge({
    candidateId: "publisher-candidate-1", hostname: "Publisher.Example.",
    store, now, cryptoProvider: globalThis.crypto
  });
  return { store, challenge };
}
test("creates a random 256-bit nonce bound to candidate and normalized hostname", async () => {
  const { challenge } = await fixture();
  assert.equal(challenge.hostname, "publisher.example");
  assert.match(challenge.dnsTxt.value, /^pinkqueenplus-verification=[a-f0-9]{64}$/);
  assert.equal(challenge.httpsBody, challenge.dnsTxt.value);
  assert.equal(challenge.expiresAt, now + 900_000);
});
test("accepts an exact server-resolved DNS TXT proof once", async () => {
  const { store, challenge } = await fixture();
  const result = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now,
    proofResolver: async () => ({ hostname: challenge.hostname, method: "dns_txt", value: challenge.dnsTxt.value })
  });
  assert.equal(result.verified, true);
  assert.equal(result.method, "dns_txt");
  const replay = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now,
    proofResolver: async () => ({ hostname: challenge.hostname, method: "dns_txt", value: challenge.dnsTxt.value })
  });
  assert.equal(replay.reason, "challenge_not_found_or_consumed");
});
test("rejects wrong hostname, candidate, method, and token", async () => {
  const { store, challenge } = await fixture();
  const mismatch = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: "other.example", store, now, proofResolver: async () => ({})
  });
  assert.equal(mismatch.reason, "challenge_binding_mismatch");
  const invalidProof = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now,
    proofResolver: async () => ({ hostname: challenge.hostname, method: "dns_txt", value: "forged" })
  });
  assert.equal(invalidProof.reason, "domain_control_proof_mismatch");
});
test("rejects expired challenges and invalid clocks", async () => {
  const { store, challenge } = await fixture();
  const expired = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now: challenge.expiresAt,
    proofResolver: async () => ({ hostname: challenge.hostname, method: "dns_txt", value: challenge.dnsTxt.value })
  });
  assert.equal(expired.reason, "challenge_expired");
  const badClock = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now: Number.NaN, proofResolver: async () => ({})
  });
  assert.equal(badClock.reason, "invalid_verifier_clock");
});
test("fails closed when resolver, store, or atomic consume is unavailable", async () => {
  const { store, challenge } = await fixture();
  const missing = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store, now
  });
  assert.equal(missing.reason, "verification_dependencies_missing");
  const consumeUnavailable = { get: store.get, consume: async () => false };
  const raced = await verifyDomainControlChallenge({
    challengeId: challenge.challengeId, candidateId: challenge.candidateId,
    hostname: challenge.hostname, store: consumeUnavailable, now,
    proofResolver: async () => ({ hostname: challenge.hostname, method: "https_well_known", value: challenge.httpsBody })
  });
  assert.equal(raced.reason, "challenge_replayed_or_raced");
});
test("rejects invalid challenge lifetimes and malformed hostnames", async () => {
  const store = memoryStore();
  await assert.rejects(() => createDomainControlChallenge({
    candidateId: "candidate", hostname: "localhost", store, now
  }));
  await assert.rejects(() => createDomainControlChallenge({
    candidateId: "candidate", hostname: "publisher.example", store, now, ttlSeconds: 3600
  }));
});
