import assert from "node:assert/strict";

const base = "http://127.0.0.1:8787";
async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    try {
      const response = await fetch(base, { signal: AbortSignal.timeout(1500) });
      if (response.status === 404) return;
      if (response.status >= 500) throw new Error(`Local Worker returned HTTP ${response.status} during startup.`);
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error("Local Wrangler D1 test Worker did not start.");
}
async function post(path, body = {}) {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000)
  });
  const data = await response.json();
  assert.equal(response.ok, true, JSON.stringify(data));
  return data;
}

await waitForServer();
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

console.log("MODERATOR D1 LOCAL BINDING INTEGRATION: PASS");
console.log("Create, SHA-256-only persistence, resolve, revoke, and idempotent revoke: PASS");
