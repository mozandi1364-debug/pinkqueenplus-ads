import test from "node:test";
import assert from "node:assert/strict";
import { createD1AuthorizationReplayStore } from "../outreach/publisher-authorization-replay-d1.mjs";

test("claims an authorization once using a conditional insert", async () => {
  const statements = [];
  const db = {
    prepare(sql) {
      return { bind(...values) { return { async run() {
        statements.push({ sql, values });
        return { meta: { changes: 1 } };
      } }; } };
    }
  };
  const store = createD1AuthorizationReplayStore(db);
  const claimed = await store.claimOnce({
    candidateId: "candidate_12345678", documentDigest: "a".repeat(64),
    expiresAt: 1800000000000, now: 1790000000000
  });
  assert.equal(claimed, true);
  assert.match(statements[0].sql, /INSERT INTO pp_publisher_authorization_replays/i);
  assert.match(statements[0].sql, /ON CONFLICT\s*\(candidate_id, document_digest\) DO NOTHING/i);
  assert.deepEqual(statements[0].values.slice(0, 2), ["candidate_12345678", "a".repeat(64)]);
});

test("returns false when another request already claimed the authorization", async () => {
  const db = { prepare: () => ({ bind: () => ({ run: async () => ({ meta: { changes: 0 } }) }) }) };
  const store = createD1AuthorizationReplayStore(db);
  assert.equal(await store.claimOnce({
    candidateId: "candidate_12345678", documentDigest: "a".repeat(64),
    expiresAt: 1800000000000, now: 1790000000000
  }), false);
});

test("fails closed for malformed replay claims and missing D1 binding", async () => {
  assert.throws(() => createD1AuthorizationReplayStore(null), /d1_database_required/);
  const store = createD1AuthorizationReplayStore({
    prepare: () => ({ bind: () => ({ run: async () => ({ meta: { changes: 1 } }) }) })
  });
  await assert.rejects(() => store.claimOnce({
    candidateId: "x", documentDigest: "bad", expiresAt: 0, now: 1
  }), /invalid_replay_claim/);
});

test("allows exactly one winner when concurrent requests claim the same authorization", async () => {
  const claimedKeys = new Set();
  const db = {
    prepare() {
      return { bind(candidateId, digest) {
        return { async run() {
          // Simulate the atomic uniqueness outcome returned by D1.
          const key = candidateId + ":" + digest;
          if (claimedKeys.has(key)) return { meta: { changes: 0 } };
          claimedKeys.add(key);
          await Promise.resolve();
          return { meta: { changes: 1 } };
        } };
      } };
    }
  };
  const store = createD1AuthorizationReplayStore(db);
  const claim = () => store.claimOnce({
    candidateId: "candidate_12345678", documentDigest: "b".repeat(64),
    expiresAt: 1800000000000, now: 1790000000000
  });
  const results = await Promise.all(Array.from({ length: 20 }, claim));
  assert.equal(results.filter(Boolean).length, 1);
  assert.equal(results.filter(value => value === false).length, 19);
});
