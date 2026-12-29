import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Miniflare } from "miniflare";

const root = new URL("../", import.meta.url);
const workerPath = fileURLToPath(new URL("../tests/d1-local/worker.mjs", import.meta.url));
const prerequisites = await readFile(new URL("../tests/d1-local/prerequisites.sql", import.meta.url), "utf8");
const migration = await readFile(new URL("../migrations/20261230_moderator_sessions.sql", import.meta.url), "utf8");

const mf = new Miniflare({
  scriptPath: workerPath,
  modules: true,
  compatibilityDate: "2026-12-30",
  d1Databases: { DB: "c1b6d8e2-3f45-4a67-8b90-123456789abc" }
});

async function post(path, body = {}) {
  const response = await mf.dispatchFetch("http://localhost" + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const data = await response.json();
  assert.equal(response.ok, true, JSON.stringify(data));
  return data;
}

try {
  const db = await mf.getD1Database("DB");
  await db.exec(prerequisites);
  await db.exec(migration);

  assert.deepEqual(await post("/_test/seed"), { seeded: true });
  const created = await post("/_test/session");
  assert.match(created.cookieToken, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(created.sessionRecord.tokenHash.length, 64);
  assert.equal(JSON.stringify(created.sessionRecord).includes(created.cookieToken), false);

  const resolved = await post("/_test/resolve", { tokenHash: created.sessionRecord.tokenHash });
  assert.equal(resolved.session.active, true);
  assert.equal(resolved.session.user.role, "moderator");
  assert.equal(resolved.session.user.id, "local_mod_123456");

  assert.deepEqual(await post("/_test/revoke", { tokenHash: created.sessionRecord.tokenHash }), { revoked: true });
  const afterRevoke = await post("/_test/resolve", { tokenHash: created.sessionRecord.tokenHash });
  assert.equal(afterRevoke.session.active, false);
  assert.deepEqual(await post("/_test/revoke", { tokenHash: created.sessionRecord.tokenHash }), { revoked: false });

  console.log("MODERATOR MINIFLARE D1 BINDING INTEGRATION: PASS");
  console.log("Create, SHA-256-only persistence, resolve, revoke, and idempotent revoke: PASS");
} finally {
  await mf.dispose();
}
