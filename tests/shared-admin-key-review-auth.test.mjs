import test from "node:test";
import assert from "node:assert/strict";
import { createSharedAdminKeyModeratorAuthenticator } from "../shared-admin-key-review-auth.mjs";

test("labels successful shared-key authorization honestly without claiming individual identity", async () => {
  const authenticate = createSharedAdminKeyModeratorAuthenticator(async request => request.headers.get("X-Admin-Key") === "valid-test-key");
  const result = await authenticate(new Request("https://example.test", { headers: { "X-Admin-Key": "valid-test-key" } }));
  assert.deepEqual(result, {
    authenticated: true,
    role: "moderator",
    identityType: "shared_admin_key",
    ref: "shared_admin_key"
  });
});

test("rejects failed shared-key authorization", async () => {
  let calls = 0;
  const authenticate = createSharedAdminKeyModeratorAuthenticator(async () => { calls++; return false; });
  assert.equal(await authenticate(new Request("https://example.test")), null);
  assert.equal(calls, 1);
});

test("requires a server-side verifier callback", () => {
  assert.throws(() => createSharedAdminKeyModeratorAuthenticator(null), TypeError);
});
