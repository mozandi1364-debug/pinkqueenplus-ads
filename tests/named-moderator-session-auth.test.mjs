import test from "node:test";
import assert from "node:assert/strict";
import { createNamedModeratorSessionAuthenticator, namedModeratorSessionCookiePolicy } from "../named-moderator-session-auth.mjs";

const now = Date.parse("2026-12-30T12:00:00.000Z");
const valid = {
  active: true,
  revokedAt: null,
  expiresAt: "2026-12-30T20:00:00.000Z",
  mfaVerifiedAt: "2026-12-30T11:00:00.000Z",
  user: { id: "moderator_123456", active: true, role: "moderator" }
};
const request = token => new Request("https://example.test/admin/reviews", {
  headers: { Cookie: "__Host-pp_admin_session=" + token }
});

test("resolves individual moderator identity only from a server-resolved HttpOnly session", async () => {
  let lookedUp = null;
  const auth = createNamedModeratorSessionAuthenticator({
    resolveSession: async token => { lookedUp = token; return valid; },
    clock: () => now
  });
  const result = await auth(request("a".repeat(48)));
  assert.equal(lookedUp, "a".repeat(48));
  assert.deepEqual(result, {
    authenticated: true,
    role: "moderator",
    identityType: "individual_moderator",
    ref: "moderator_123456"
  });
});

test("rejects absent, malformed and non-cookie session tokens", async () => {
  let lookups = 0;
  const auth = createNamedModeratorSessionAuthenticator({ resolveSession: async () => { lookups++; return valid; }, clock: () => now });
  assert.equal(await auth(new Request("https://example.test", { headers: { Authorization: "Bearer " + "a".repeat(48) } })), null);
  assert.equal(await auth(request("short")), null);
  assert.equal(await auth(new Request("https://example.test")), null);
  assert.equal(lookups, 0);
});

test("rejects duplicate moderator session cookies instead of choosing one", async () => {
  let lookups = 0;
  const token = "e".repeat(48);
  const auth = createNamedModeratorSessionAuthenticator({
    resolveSession: async () => { lookups++; return valid; },
    clock: () => now
  });
  const duplicate = new Request("https://example.test/admin/reviews", {
    headers: { Cookie: "__Host-pp_admin_session=" + token + "; __Host-pp_admin_session=" + "f".repeat(48) }
  });
  assert.equal(await auth(duplicate), null);
  assert.equal(lookups, 0);
});

test("rejects revoked, inactive and expired sessions", async t => {
  for (const [name, patch] of [
    ["revoked", { revokedAt: "2026-12-30T11:30:00.000Z" }],
    ["inactive session", { active: false }],
    ["expired", { expiresAt: "2026-12-30T11:59:59.000Z" }]
  ]) {
    await t.test(name, async () => {
      const auth = createNamedModeratorSessionAuthenticator({ resolveSession: async () => ({ ...valid, ...patch }), clock: () => now });
      assert.equal(await auth(request("b".repeat(48))), null);
    });
  }
});

test("requires active moderator role and fresh MFA", async t => {
  for (const [name, patch] of [
    ["inactive user", { active: false }],
    ["publisher role", { role: "publisher" }],
    ["invalid user ID", { id: "x" }]
  ]) {
    await t.test(name, async () => {
      const auth = createNamedModeratorSessionAuthenticator({ resolveSession: async () => ({ ...valid, user: { ...valid.user, ...patch } }), clock: () => now });
      assert.equal(await auth(request("c".repeat(48))), null);
    });
  }
});

test("publishes secure host-only cookie policy", () => {
  assert.deepEqual(namedModeratorSessionCookiePolicy, {
    name: "__Host-pp_admin_session",
    httpOnly: true,
    secure: true,
    sameSite: "Strict",
    path: "/",
    maxAgeSeconds: 28800,
    domain: null
  });
});

test("requires trusted server resolver and bounded MFA window", () => {
  assert.throws(() => createNamedModeratorSessionAuthenticator({ resolveSession: null }), TypeError);
  assert.throws(() => createNamedModeratorSessionAuthenticator({ resolveSession: () => valid, maxMfaAgeMs: 0 }), TypeError);
});

test("rejects stale and future MFA timestamps from the server session record", async t => {
  for (const [name, patch] of [
    ["stale MFA", { mfaVerifiedAt: "2026-12-29T23:59:59.000Z" }],
    ["future MFA", { mfaVerifiedAt: "2026-12-30T12:01:00.000Z" }]
  ]) {
    await t.test(name, async () => {
      const auth = createNamedModeratorSessionAuthenticator({ resolveSession: async () => ({ ...valid, ...patch }), clock: () => now });
      assert.equal(await auth(request("d".repeat(48))), null);
    });
  }
});
