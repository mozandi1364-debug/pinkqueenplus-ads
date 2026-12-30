import test from "node:test";
import assert from "node:assert/strict";
import { createModerationRouteAuthenticator } from "../moderator-admin-route-auth.mjs";
import { digestModeratorSessionToken } from "../named-moderator-session-auth.mjs";

const token = "A".repeat(43);
const now = Date.parse("2026-12-30T17:00:00.000Z");
const cookieRequest = value => new Request("https://pinkqueenplus-ads-preview.pages.dev/api/admin/listings", {
  method: "GET",
  headers: value ? { Cookie: "__Host-pp_admin_session=" + value } : {}
});
const activeSession = overrides => ({
  active: true,
  revokedAt: null,
  expiresAt: new Date(now + 60_000).toISOString(),
  mfaVerifiedAt: new Date(now - 60_000).toISOString(),
  user: { active: true, role: "moderator", id: "moderator_user_01" },
  ...overrides
});

test("moderation route authorizer rejects requests without a moderator cookie before D1 lookup", async () => {
  let lookups = 0;
  const authorize = createModerationRouteAuthenticator({
    clock: () => now,
    resolveSession: async () => { lookups++; return activeSession(); }
  });
  assert.equal(await authorize(cookieRequest(null)), null);
  assert.equal(lookups, 0);
});

test("moderation route authorizer rejects revoked, expired, stale-MFA and non-moderator sessions", async t => {
  const cases = [
    ["revoked", activeSession({ revokedAt: new Date(now - 1000).toISOString() })],
    ["expired", activeSession({ expiresAt: new Date(now - 1).toISOString() })],
    ["stale MFA", activeSession({ mfaVerifiedAt: new Date(now - 13 * 60 * 60 * 1000).toISOString() })],
    ["non-moderator", activeSession({ user: { active: true, role: "publisher", id: "moderator_user_01" } })],
    ["inactive user", activeSession({ user: { active: false, role: "moderator", id: "moderator_user_01" } })]
  ];
  for (const [name, session] of cases) {
    await t.test(name, async () => {
      const authorize = createModerationRouteAuthenticator({
        clock: () => now,
        resolveSession: async hash => {
          assert.equal(hash, await digestModeratorSessionToken(token));
          return session;
        }
      });
      assert.equal(await authorize(cookieRequest(token)), null);
    });
  }
});

test("moderation route authorizer returns only server-resolved reviewer identity for a fresh MFA session", async () => {
  const authorize = createModerationRouteAuthenticator({
    clock: () => now,
    resolveSession: async hash => {
      assert.equal(hash, await digestModeratorSessionToken(token));
      return activeSession();
    }
  });
  assert.deepEqual(await authorize(cookieRequest(token)), {
    authenticated: true,
    role: "moderator",
    identityType: "individual_moderator",
    ref: "moderator_user_01"
  });
});

test("named moderator route allow-list accepts only intended paths and methods", async () => {
  const { isNamedModeratorRoute } = await import("../moderator-admin-route-auth.mjs");
  const valid = [
    ["/api/admin/listings", "GET"],
    ["/api/admin/reports", "GET"],
    ["/api/admin/users/0123456789abcdef/suspend", "POST"],
    ["/api/admin/users/0123456789abcdef/restore", "POST"],
    ["/api/admin/listings/0123456789abcdef/verify-owner", "POST"],
    ["/api/admin/listings/0123456789abcdef/verify-metrics", "POST"],
    ["/api/admin/listings/0123456789abcdef/approve", "POST"],
    ["/api/admin/listings/0123456789abcdef/reject", "POST"],
    ["/api/admin/reports/0123456789abcdef/review", "POST"],
    ["/api/admin/reports/0123456789abcdef/dismiss", "POST"]
  ];
  for (const [path, method] of valid) assert.equal(isNamedModeratorRoute(path, method), true, path);
  const invalid = [
    ["/api/admin/users/not-hex/suspend", "POST"],
    ["/api/admin/listings/0123456789abcdef/delete", "POST"],
    ["/api/admin/reports/0123456789abcdef/approve", "POST"],
    ["/api/admin/listings/0123456789abcdef/approve", "GET"],
    ["/api/admin/listings", "POST"],
    ["/api/admin/prospects/candidates", "GET"],
    ["/api/admin/gmail-test", "POST"]
  ];
  for (const [path, method] of invalid) assert.equal(isNamedModeratorRoute(path, method), false, path);
});
