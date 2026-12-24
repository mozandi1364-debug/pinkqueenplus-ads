import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

function fakeEnv() {
  return {
    DB: {
      prepare(sql) {
        const statement = {
          bind() { return this; },
          first: async () => sql.includes("key_hash") ? ({ key_hash: "not-the-admin-key" }) : ({ count: 1 })
        };
        return statement;
      }
    }
  };
}

test("global prospect list endpoint is admin-only", async () => {
  const request = new Request("https://worker.test/api/admin/prospects/candidates");
  const response = await worker.fetch(request, fakeEnv());
  assert.equal(response.status, 403);
});

test("global prospect review endpoint is matched and admin-only", async () => {
  const request = new Request("https://worker.test/api/admin/prospects/candidates/prospect-123/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reviewStatus: "reviewed" })
  });
  const response = await worker.fetch(request, fakeEnv());
  assert.equal(response.status, 403);
});
