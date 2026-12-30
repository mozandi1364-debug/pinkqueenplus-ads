import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("moderator login and logout are routed before the shared admin-key guard", async () => {
  const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const routeIndex = worker.indexOf('path === "/api/admin/moderator/login"');
  const statusIndex = worker.indexOf('path === "/api/admin/moderator/session"');
  const genericAdminGuardIndex = worker.indexOf('if (path.startsWith("/api/admin/"))');
  assert.ok(routeIndex >= 0 && statusIndex >= 0 && genericAdminGuardIndex >= 0);
  assert.ok(routeIndex < genericAdminGuardIndex);
  assert.match(worker, /createModeratorLoginRoute\(\{/);
});

test("moderator route uses the explicit grant, enrolled MFA, bounded sessions and one-use MFA primitives", async () => {
  const route = await readFile(new URL("../moderator-login-route.mjs", import.meta.url), "utf8");
  assert.match(route, /pp_moderator_access/);
  assert.match(route, /pp_user_mfa/);
  assert.match(route, /pp_mfa_challenges/);
  assert.match(route, /pp_mfa_recovery_codes/);
  assert.match(route, /verifyTotp/);
  assert.match(route, /sessions\.revoke/);
  assert.match(route, /digestModeratorSessionToken/);
});

test("moderator route does not create moderator grants or accept browser role fields", async () => {
  const route = await readFile(new URL("../moderator-login-route.mjs", import.meta.url), "utf8");
  assert.doesNotMatch(route, /INSERT\s+INTO\s+pp_moderator_access/i);
  assert.doesNotMatch(route, /body\.role|body\.userId/);
});

test("logout handling is scoped to the explicit logout endpoint", async () => {
  const route = await readFile(new URL("../moderator-login-route.mjs", import.meta.url), "utf8");
  assert.match(route, /pathname\.endsWith\("\/logout"\) && \(request\.method === "DELETE" \|\| request\.method === "POST"\)/);
});
