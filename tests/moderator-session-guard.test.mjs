import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

test("moderator session lookup requires an active grant, MFA enrollment, and an unrevoked unexpired session", async () => {
  const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const start = source.indexOf("async function moderatorSessionFor");
  const end = source.indexOf("\nasync function hiveAdminAuthorized", start);
  assert.ok(start >= 0 && end > start, "moderator session guard must exist");
  const guard = source.slice(start, end);
  assert.match(guard, /JOIN pp_moderator_access a ON a\.user_id=u\.id AND a\.revoked_at IS NULL/);
  assert.match(guard, /JOIN pp_user_mfa m ON m\.user_id=u\.id AND m\.enabled_at IS NOT NULL/);
  assert.match(guard, /s\.revoked_at IS NULL AND julianday\(s\.expires_at\)>julianday\('now'\)/);
  assert.match(guard, /s\.token_hash=\?/);
  assert.match(guard, /u\.status='active' AND u\.email_verified_at IS NOT NULL/);
});

test("moderator workspace denies a supplied cookie when no matching MFA-backed session exists", async () => {
  const queries = [];
  const DB = {
    prepare(sql) {
      const statement = {
        bind(...params) { statement.params = params; return statement; },
        async first() {
          queries.push({ sql, params: statement.params || [] });
          if (sql.startsWith("INSERT INTO pp_rate_limits")) return { count: 1 };
          if (sql.includes("FROM pp_moderator_sessions s")) return null;
          return null;
        },
        async run() { return { success: true, meta: { changes: 1 } }; },
        async all() { return { results: [] }; }
      };
      return statement;
    }
  };
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/listings", {
    method: "GET",
    headers: { Cookie: "__Host-pp_admin_session=" + "a".repeat(64) }
  });
  const response = await worker.fetch(request, { DB }, {});
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { error: "Moderator authentication required." });
  const sessionQuery = queries.find(x => x.sql.includes("FROM pp_moderator_sessions s"));
  assert.ok(sessionQuery, "moderator session query must execute");
  assert.match(sessionQuery.sql, /pp_moderator_access/);
  assert.match(sessionQuery.sql, /pp_user_mfa/);
});
