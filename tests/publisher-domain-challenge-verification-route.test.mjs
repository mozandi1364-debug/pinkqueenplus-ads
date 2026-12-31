import test from "node:test";
import assert from "node:assert/strict";
import { verifyCandidateDomainChallenge } from "../outreach/publisher-domain-challenge-route.mjs";

const candidateId = "prospect-CN-ai-drone-20261224";
const challengeId = "a".repeat(32);
const hostname = "publisher.example";
const nonce = "b".repeat(64);
const now = 1_800_000_000_000;
async function sha(value) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map(v => v.toString(16).padStart(2, "0")).join("");
}
function dbFixture({ present = true } = {}) {
  const calls = [];
  const record = { challenge_id: challengeId, candidate_id: candidateId, hostname, nonce_digest: null, expires_at: now + 600_000 };
  return {
    calls, record,
    async init() { record.nonce_digest = await sha(nonce); },
    prepare(sql) {
      return { bind(...params) {
        calls.push({ sql, params });
        return {
          async first() {
            if (sql.startsWith("SELECT prospect_id")) return { prospect_id: candidateId, website_host: hostname };
            if (sql.includes("FROM pp_publisher_domain_challenges")) return present ? record : null;
            if (sql.startsWith("DELETE FROM pp_publisher_domain_challenges")) {
              if (!present || params[1] !== record.nonce_digest || params[2] >= record.expires_at) return null;
              present = false;
              return { challenge_id: challengeId };
            }
            return null;
          }
        };
      }};
    }
  };
}

test("verifies matching DNS proof and atomically consumes challenge once", async () => {
  const db = dbFixture();
  await db.init();
  const result = await verifyCandidateDomainChallenge({
    db, candidateId, challengeId, enabled: true, now,
    proofResolver: async input => {
      assert.equal(input.hostname, hostname);
      assert.equal(input.dnsTxtName, "_pinkqueenplus-verification." + hostname);
      return { hostname, method: "dns_txt", value: "pinkqueenplus-verification=" + nonce };
    }
  });
  assert.equal(result.ok, true);
  assert.equal(result.status, 200);
  assert.equal(result.verification.method, "dns_txt");
  assert.equal(db.calls.some(call => call.sql.startsWith("DELETE FROM pp_publisher_domain_challenges")), true);
});

test("rejects bad proof and does not consume challenge", async () => {
  const db = dbFixture();
  await db.init();
  const result = await verifyCandidateDomainChallenge({
    db, candidateId, challengeId, enabled: true, now,
    proofResolver: async () => ({ hostname, method: "dns_txt", value: "pinkqueenplus-verification=" + "c".repeat(64) })
  });
  assert.equal(result.ok, false);
  assert.equal(result.status, 409);
  assert.equal(db.calls.some(call => call.sql.startsWith("DELETE FROM pp_publisher_domain_challenges")), false);
});

test("fails closed when feature disabled or candidate binding is invalid", async () => {
  const db = dbFixture();
  assert.equal((await verifyCandidateDomainChallenge({ db, candidateId, challengeId, enabled: false })).status, 404);
  assert.equal((await verifyCandidateDomainChallenge({ db, candidateId: "../bad", challengeId, enabled: true })).status, 400);
  assert.equal(db.calls.length, 0);
});
