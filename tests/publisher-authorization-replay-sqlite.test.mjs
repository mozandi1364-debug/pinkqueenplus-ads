import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { createD1AuthorizationReplayStore } from "../outreach/publisher-authorization-replay-d1.mjs";

test("D1 replay adapter enforces the real SQLite migration uniqueness constraint", async () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(readFileSync("migrations/20270101_publisher_authorization_replays.sql", "utf8"));
    const d1 = {
      prepare(sql) {
        return {
          bind(...values) {
            return {
              async run() {
                const result = db.prepare(sql).run(...values);
                return { meta: { changes: Number(result.changes) } };
              }
            };
          }
        };
      }
    };
    const store = createD1AuthorizationReplayStore(d1);
    const claim = {
      candidateId: "candidate_12345678",
      documentDigest: "d".repeat(64),
      expiresAt: 1800000000000,
      now: 1790000000000
    };
    assert.equal(await store.claimOnce(claim), true);
    assert.equal(await store.claimOnce(claim), false);
    assert.equal(db.prepare("SELECT COUNT(*) AS count FROM pp_publisher_authorization_replays").get().count, 1);
  } finally {
    db.close();
  }
});
