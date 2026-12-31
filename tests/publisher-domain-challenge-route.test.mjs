import test from "node:test";
import assert from "node:assert/strict";
import { createCandidateDomainChallenge } from "../outreach/publisher-domain-challenge-route.mjs";

function fakeDb(candidate = { prospect_id: "prospect-CN-ai-drone-20261224", website_host: "publisher.example" }) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...params) {
          calls.push({ sql, params });
          return {
            async first() {
              if (sql.startsWith("SELECT prospect_id")) return candidate;
              return null;
            },
            async run() { return { success: true }; }
          };
        }
      };
    }
  };
}

test("feature remains disabled unless explicit staging flag is true", async () => {
  const db = fakeDb();
  const result = await createCandidateDomainChallenge({ db, candidateId: "prospect-CN-ai-drone-20261224", enabled: false });
  assert.deepEqual(result, { ok: false, status: 404, error: "feature_disabled" });
  assert.equal(db.calls.length, 0);
});

test("rejects malformed candidate IDs before database access", async () => {
  const db = fakeDb();
  const result = await createCandidateDomainChallenge({ db, candidateId: "../candidate", enabled: true });
  assert.equal(result.error, "invalid_candidate_id");
  assert.equal(db.calls.length, 0);
});

test("loads hostname from candidate record and persists a challenge digest", async () => {
  const db = fakeDb();
  const result = await createCandidateDomainChallenge({
    db, candidateId: "prospect-CN-ai-drone-20261224", enabled: true,
    now: 1_800_000_000_000, cryptoProvider: globalThis.crypto
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 201);
  assert.equal(result.challenge.hostname, "publisher.example");
  assert.equal(result.challenge.expiresAt, 1_800_000_900_000);
  assert.equal(db.calls.length, 2);
  assert.match(db.calls[0].sql, /SELECT prospect_id, website_host/);
  assert.match(db.calls[1].sql, /INSERT INTO pp_publisher_domain_challenges/);
  assert.equal(db.calls[1].params[0], result.challenge.challengeId);
  assert.equal(db.calls[1].params[1], "prospect-CN-ai-drone-20261224");
  assert.equal(db.calls[1].params[2], "publisher.example");
  assert.match(db.calls[1].params[3], /^[a-f0-9]{64}$/);
  assert.notEqual(db.calls[1].params[3], result.challenge.httpsBody.split("=")[1]);
});

test("does not create a challenge for an unknown candidate", async () => {
  const db = fakeDb(null);
  const result = await createCandidateDomainChallenge({
    db, candidateId: "prospect-CN-ai-drone-20261224", enabled: true
  });
  assert.deepEqual(result, { ok: false, status: 404, error: "candidate_not_found" });
  assert.equal(db.calls.length, 1);
});
