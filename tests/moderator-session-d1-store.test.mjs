import test from "node:test";
import assert from "node:assert/strict";
import { createD1ModeratorSessionStore } from "../moderator-session-d1-store.mjs";

function mockDb({ insertChanges = 1, row = null, updateChanges = 1 } = {}) {
  const calls = [];
  return {
    calls,
    prepare(sql) {
      return {
        bind(...args) {
          calls.push({ sql, args });
          return {
            async run() {
              return { meta: { changes: sql.startsWith("INSERT") ? insertChanges : updateChanges } };
            },
            async first() { return row; }
          };
        }
      };
    }
  };
}

const input = {
  userId: "moderator_123456",
  createdAt: "2026-12-30T12:00:00.000Z",
  expiresAt: "2026-12-30T20:00:00.000Z",
  mfaVerifiedAt: "2026-12-30T11:00:00.000Z"
};

test("creates session with hashed token only and requires moderator grant, active user and enrolled MFA", async () => {
  const db = mockDb();
  const store = createD1ModeratorSessionStore(db, { clock: () => new Date(input.createdAt) });
  const created = await store.create(input);
  assert.match(created.cookieToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(created.sessionRecord.tokenHash.length, 64);
  assert.equal(created.sessionRecord.createdAt, input.createdAt);
  assert.equal(created.sessionRecord.expiresAt, "2026-12-30T20:00:00.000Z");
  const call = db.calls[0];
  assert.equal(call.sql.startsWith("INSERT INTO pp_moderator_sessions"), true);
  assert.equal(call.args.length, 7);
  assert.match(call.sql, /pp_moderator_access/);
  assert.match(call.sql, /pp_user_mfa/);
  assert.equal(call.args.includes(created.cookieToken), false);
  assert.equal(JSON.stringify(call.args).includes(created.cookieToken), false);
});

test("rejects session creation when explicit grant insert affects no row", async () => {
  const db = mockDb({ insertChanges: 0 });
  const store = createD1ModeratorSessionStore(db, { clock: () => new Date(input.createdAt) });
  await assert.rejects(() => store.create(input));
});

test("rejects stale and future MFA timestamps before touching D1", async () => {
  const db = mockDb();
  const store = createD1ModeratorSessionStore(db, { clock: () => new Date(input.createdAt) });
  await assert.rejects(() => store.create({ userId: input.userId, mfaVerifiedAt: "2026-12-29T23:59:59.000Z" }));
  await assert.rejects(() => store.create({ userId: input.userId, mfaVerifiedAt: "2026-12-30T12:00:01.000Z" }));
  assert.equal(db.calls.length, 0);
});

test("resolves only active, verified moderator access from the hashed token", async () => {
  const row = {
    token_hash: "a".repeat(64),
    user_id: "moderator_123456",
    created_at: input.createdAt,
    expires_at: input.expiresAt,
    mfa_verified_at: input.mfaVerifiedAt,
    revoked_at: null,
    user_status: "active",
    email_verified_at: input.createdAt,
    access_revoked_at: null
  };
  const db = mockDb({ row });
  const store = createD1ModeratorSessionStore(db);
  const resolved = await store.resolve("a".repeat(64));
  assert.equal(resolved.user.role, "moderator");
  assert.equal(resolved.user.id, row.user_id);
  assert.equal(db.calls[0].args[0], "a".repeat(64));
  assert.match(db.calls[0].sql, /pp_moderator_access/);
  assert.match(db.calls[0].sql, /pp_user_mfa/);
});

test("fails closed for missing, inactive, unverified or revoked moderator access", async t => {
  for (const [name, row] of [
    ["missing", null],
    ["inactive user", { user_status: "disabled", email_verified_at: input.createdAt, access_revoked_at: null }],
    ["unverified user", { user_status: "active", email_verified_at: null, access_revoked_at: null }],
    ["revoked grant", { user_status: "active", email_verified_at: input.createdAt, access_revoked_at: input.createdAt }],
    ["MFA enrollment no longer active", null]
  ]) {
    await t.test(name, async () => {
      const store = createD1ModeratorSessionStore(mockDb({ row }));
      assert.equal(await store.resolve("b".repeat(64)), null);
    });
  }
});

test("revokes a session using a server timestamp and opaque hash", async () => {
  const db = mockDb();
  const store = createD1ModeratorSessionStore(db, { clock: () => new Date(input.createdAt) });
  assert.equal(await store.revoke("c".repeat(64)), true);
  assert.equal(db.calls[0].args[0], input.createdAt);
  assert.equal(db.calls[0].args[1], "c".repeat(64));
  assert.match(db.calls[0].sql, /revoked_at IS NULL/);
});

test("rejects malformed hashes without querying D1", async () => {
  const db = mockDb();
  const store = createD1ModeratorSessionStore(db);
  assert.equal(await store.resolve("raw-token"), null);
  assert.equal(await store.revoke("raw-token"), false);
  assert.equal(db.calls.length, 0);
});

test("requires a D1 database binding", () => {
  assert.throws(() => createD1ModeratorSessionStore(null), TypeError);
});
