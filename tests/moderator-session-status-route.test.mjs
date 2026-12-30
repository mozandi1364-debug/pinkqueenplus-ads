import assert from "node:assert/strict";
import test from "node:test";
import { createModeratorSessionStatusHandler } from "../moderator-session-status-route.mjs";

const now = Date.parse("2026-12-30T12:00:00.000Z");
const token = "A".repeat(43);
const hash = "a".repeat(64);

function fakeDb(row) {
  return {
    prepare(sql) {
      return {
        bind(value) {
          assert.equal(value, hash);
          return {
            async first() {
              if (sql.includes("SELECT s.token_hash")) return row;
              return null;
            }
          };
        }
      };
    }
  };
}

test("returns only authenticated moderator identity for a valid named session", async () => {
  const db = fakeDb({
    token_hash: hash, user_id: "moderator_123", created_at: "2026-12-30T11:00:00.000Z",
    expires_at: "2026-12-30T19:00:00.000Z", mfa_verified_at: "2026-12-30T11:30:00.000Z",
    revoked_at: null, user_status: "active", email_verified_at: "2026-01-01T00:00:00.000Z",
    access_revoked_at: null
  });
  const handler = createModeratorSessionStatusHandler({ db, clock: () => now });
  const response = await handler(new Request("https://example.test/api/admin/moderator/session", {
    headers: { Cookie: "__Host-pp_admin_session=" + token }
  }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    authenticated: true, role: "moderator", identityType: "individual_moderator", reviewerRef: "moderator_123"
  });
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("rejects missing, revoked, expired and non-moderator sessions", async t => {
  const cases = [
    ["missing cookie", null, ""],
    ["revoked", { active: false, revokedAt: "2026-12-30T11:00:00.000Z" }, "__Host-pp_admin_session=" + token],
    ["expired", { active: true, revokedAt: null, expiresAt: "2026-12-30T11:59:00.000Z", mfaVerifiedAt: "2026-12-30T11:30:00.000Z", user: { id: "moderator_123", active: true, role: "moderator" } }, "__Host-pp_admin_session=" + token]
  ];
  for (const [name, row, cookie] of cases) {
    await t.test(name, async () => {
      const db = fakeDb(row);
      const handler = createModeratorSessionStatusHandler({ db, clock: () => now });
      const response = await handler(new Request("https://example.test/api/admin/moderator/session", { headers: cookie ? { Cookie: cookie } : {} }));
      assert.equal(response.status, 401);
    });
  }
});

test("rejects non-GET methods", async () => {
  const handler = createModeratorSessionStatusHandler({ db: fakeDb(null), clock: () => now });
  const response = await handler(new Request("https://example.test/api/admin/moderator/session", { method: "POST" }));
  assert.equal(response.status, 405);
});

test("fails closed when the session store reports a non-moderator role", async () => {
  const db = fakeDb({
    active: true, revokedAt: null, expiresAt: "2026-12-30T19:00:00.000Z",
    mfaVerifiedAt: "2026-12-30T11:30:00.000Z",
    user: { id: "moderator_123", active: true, role: "publisher" }
  });
  const handler = createModeratorSessionStatusHandler({ db, clock: () => now });
  const response = await handler(new Request("https://example.test/api/admin/moderator/session", {
    headers: { Cookie: "__Host-pp_admin_session=" + token }
  }));
  assert.equal(response.status, 401);
});
