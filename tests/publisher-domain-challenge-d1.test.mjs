import test from "node:test";
import assert from "node:assert/strict";
import { createD1DomainChallengeStore } from "../outreach/publisher-domain-challenge-d1.mjs";

function fakeD1({ deleteResult = true } = {}) {
  const calls = [];
  const db = { prepare(sql) {
    return { bind(...values) {
      return {
        async run() { calls.push({ sql, values, method: "run" }); return { success: true }; },
        async first() {
          calls.push({ sql, values, method: "first" });
          if (sql.startsWith("SELECT")) return { challenge_id: values[0], candidate_id: "candidate", hostname: "publisher.example", nonce_digest: "a".repeat(64), expires_at: 2000 };
          if (sql.startsWith("DELETE")) return deleteResult ? { challenge_id: values[0] } : null;
          return null;
        }
      };
    }};
  }};
  return { db, calls };
}
test("D1 adapter stores only nonce digest and retrieves challenge metadata", async () => {
  const { db, calls } = fakeD1();
  const store = createD1DomainChallengeStore(db);
  await store.put({ challengeId: "id-1", candidateId: "candidate", hostname: "publisher.example", nonceDigest: "a".repeat(64), expiresAt: 2000 });
  const record = await store.get("id-1");
  assert.equal(calls[0].method, "run");
  assert.equal(calls[0].values[3], "a".repeat(64));
  assert.equal("nonce" in record, false);
  assert.equal(record.nonceDigest, "a".repeat(64));
  assert.doesNotMatch(calls[0].sql, /nonce\s*[,)]/i);
});
test("D1 adapter uses one conditional DELETE RETURNING for atomic one-time consume", async () => {
  const { db, calls } = fakeD1();
  const store = createD1DomainChallengeStore(db);
  assert.equal(await store.consume("id-1", "a".repeat(64), 1000), true);
  assert.match(calls[0].sql, /^DELETE FROM .* WHERE challenge_id = \? AND nonce_digest = \? AND expires_at > \? RETURNING challenge_id$/);
  assert.deepEqual(calls[0].values, ["id-1", "a".repeat(64), 1000]);
});
test("D1 adapter fails closed when the conditional delete finds no unexpired row", async () => {
  const { db, calls } = fakeD1({ deleteResult: false });
  const store = createD1DomainChallengeStore(db);
  assert.equal(await store.consume("expired-or-replayed", "b".repeat(64), 3000), false);
  assert.match(calls[0].sql, /expires_at > \\?/);
});
test("D1 adapter requires an injected D1 binding", () => {
  assert.throws(() => createD1DomainChallengeStore(null), /d1_binding_required/);
});
