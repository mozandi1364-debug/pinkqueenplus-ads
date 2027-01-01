import test from "node:test";
import assert from "node:assert/strict";
import { createPublisherAuthorizationReplayStore } from "../worker.js";

test("binds the replay store to the Worker D1 database binding", async () => {
  const calls = [];
  const DB = {
    prepare(sql) {
      calls.push(sql);
      return { bind(...values) {
        return { run: async () => {
          calls.push(values);
          return { meta: { changes: 1 } };
        } };
      } };
    }
  };
  const store = createPublisherAuthorizationReplayStore({ DB });
  const claimed = await store.claimOnce({
    candidateId: "candidate_12345678",
    documentDigest: "c".repeat(64),
    expiresAt: 1800000000000,
    now: 1790000000000
  });
  assert.equal(claimed, true);
  assert.match(calls[0], /INSERT INTO pp_publisher_authorization_replays/);
});

test("fails closed when the Worker has no D1 database binding", () => {
  assert.throws(
    () => createPublisherAuthorizationReplayStore({}),
    /d1_database_required/
  );
});
