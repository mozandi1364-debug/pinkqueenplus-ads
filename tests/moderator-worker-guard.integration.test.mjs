import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const moderatorToken = "A".repeat(43);
const listingId = "0123456789abcdef0123456789abcdef";

function makeEnv({ sessionRow = null, adminKeyHash = null } = {}) {
  const calls = [];
  const writes = [];
  const DB = {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          calls.push({ kind: "first", sql, params });
          if (sql.startsWith("INSERT INTO pp_rate_limits")) return { count: 1 };
          if (sql.includes("FROM pp_moderator_sessions")) return sessionRow;
          if (sql.includes("SELECT owner_verification_status FROM pp_listings")) return { owner_verification_status: "verified" };
          if (sql.includes("FROM pp_admin_config")) return adminKeyHash ? { key_hash: adminKeyHash } : null;
          return null;
        },
        async run() {
          calls.push({ kind: "run", sql, params });
          writes.push({ sql, params });
          return { success: true, meta: { changes: 1 } };
        },
        async all() { calls.push({ kind: "all", sql, params }); return { results: [] }; }
      };
      return statement;
    }
  };
  return { env: { DB }, calls, writes };
}

async function moderationRequest(mock, { cookie, adminKey } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (cookie) headers.Cookie = "__Host-pp_admin_session=" + cookie;
  if (adminKey) headers["X-Admin-Key"] = adminKey;
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/listings/" + listingId + "/approve", {
    method: "POST",
    headers,
    body: JSON.stringify({ note: "isolated guard integration test" })
  });
  const response = await worker.fetch(request, mock.env, {});
  return { response, body: await response.json() };
}

test("actual Worker moderation endpoint rejects a request without named moderator cookie before any listing mutation", async () => {
  const mock = makeEnv();
  const { response, body } = await moderationRequest(mock);
  assert.equal(response.status, 401);
  assert.match(body.error, /Named moderator session/);
  assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_admin_config")), false);
  assert.equal(mock.writes.some(write => write.sql.includes("UPDATE pp_listings")), false);
  assert.equal(mock.writes.some(write => write.sql.includes("INSERT INTO pp_audit_events")), false);
});

test("actual Worker moderation endpoint does not accept the legacy shared admin key as a substitute for named MFA session", async () => {
  const mock = makeEnv({ adminKeyHash: "0".repeat(64) });
  const { response } = await moderationRequest(mock, { adminKey: "legacy-shared-key" });
  assert.equal(response.status, 401);
  assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_admin_config")), false);
  assert.equal(mock.writes.some(write => write.sql.includes("UPDATE pp_listings")), false);
});

test("actual Worker moderation endpoint rejects an invalid named moderator cookie without falling back to shared admin key", async () => {
  const mock = makeEnv({ sessionRow: null, adminKeyHash: "0".repeat(64) });
  const { response } = await moderationRequest(mock, { cookie: moderatorToken, adminKey: "legacy-shared-key" });
  assert.equal(response.status, 401);
  assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_moderator_sessions")), true);
  assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_admin_config")), false);
  assert.equal(mock.writes.some(write => write.sql.includes("UPDATE pp_listings")), false);
});

test("actual Worker moderation endpoint accepts a fresh server-resolved moderator session and attributes the audit event to that moderator", async () => {
  const now = Date.now();
  const reviewerRef = "moderator_user_01";
  const mock = makeEnv({
    sessionRow: {
      token_hash: "f".repeat(64),
      user_id: reviewerRef,
      created_at: new Date(now - 60_000).toISOString(),
      expires_at: new Date(now + 60 * 60_000).toISOString(),
      mfa_verified_at: new Date(now - 60_000).toISOString(),
      revoked_at: null,
      user_status: "active",
      email_verified_at: new Date(now - 24 * 60 * 60_000).toISOString(),
      access_revoked_at: null
    }
  });
  const { response, body } = await moderationRequest(mock, { cookie: moderatorToken });
  assert.equal(response.status, 200);
  assert.equal(body.status, "active");
  const listingUpdate = mock.writes.find(write => write.sql.includes("UPDATE pp_listings"));
  assert.ok(listingUpdate, "verified listing should be approved");
  const auditInsert = mock.writes.find(write => write.sql.includes("INSERT INTO pp_audit_events"));
  assert.ok(auditInsert, "moderation action should be audited");
  assert.equal(auditInsert.params[1], reviewerRef, "audit actor must be the server-resolved moderator");
});

test("every named-moderator allow-listed admin route rejects the legacy shared key before route data access", async t => {
  const routes = [
    ["GET", "/api/admin/listings"],
    ["GET", "/api/admin/reports"],
    ["POST", "/api/admin/users/0123456789abcdef0123456789abcdef/suspend"],
    ["POST", "/api/admin/users/0123456789abcdef0123456789abcdef/restore"],
    ["POST", "/api/admin/listings/0123456789abcdef0123456789abcdef/verify-owner"],
    ["POST", "/api/admin/listings/0123456789abcdef0123456789abcdef/verify-metrics"],
    ["POST", "/api/admin/listings/0123456789abcdef0123456789abcdef/approve"],
    ["POST", "/api/admin/listings/0123456789abcdef0123456789abcdef/reject"],
    ["POST", "/api/admin/reports/0123456789abcdef0123456789abcdef/review"],
    ["POST", "/api/admin/reports/0123456789abcdef0123456789abcdef/dismiss"]
  ];
  for (const [method, path] of routes) {
    await t.test(method + " " + path, async () => {
      const mock = makeEnv({ adminKeyHash: "0".repeat(64) });
      const headers = { "Content-Type": "application/json", "X-Admin-Key": "legacy-shared-key" };
      const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev" + path, {
        method, headers, ...(method === "POST" ? { body: JSON.stringify({ method: "website_control", note: "guard test" }) } : {})
      });
      const response = await worker.fetch(request, mock.env, {});
      assert.equal(response.status, 401, path);
      assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_admin_config")), false, "must not fall back to shared admin key");
      assert.equal(mock.calls.some(call => call.sql.includes("FROM pp_listings") || call.sql.includes("FROM pp_reports") || call.sql.includes("FROM pp_users")), false, "must stop before protected route data access");
      assert.equal(mock.writes.length, 0, "must not mutate data without a named moderator session");
    });
  }
});
