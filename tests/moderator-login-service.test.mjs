import test from "node:test";
import assert from "node:assert/strict";
import { createModeratorLoginService, moderatorLogoutResponse } from "../moderator-login-service.mjs";

const origin = "https://pinkqueenplus-ads-preview.pages.dev";
const now = Date.parse("2026-12-30T12:00:00.000Z");
const user = {
  id: "local_mod_123456",
  active: true,
  emailVerified: true,
  moderatorGrantActive: true,
  mfaEnrolled: true
};
const challenge = "a".repeat(64);
const token = "B".repeat(43);

function request(body, options = {}) {
  return new Request(origin + "/api/admin/session", {
    method: options.method || "POST",
    headers: {
      Origin: options.origin ?? origin,
      "Content-Type": options.contentType ?? "application/json"
    },
    body: options.method === "GET" ? undefined : JSON.stringify(body)
  });
}
function service(overrides = {}) {
  const calls = [];
  const handler = createModeratorLoginService({
    allowedOrigin: origin,
    clock: () => now,
    authenticatePassword: async credentials => { calls.push(["password", credentials]); return user; },
    createMfaChallenge: async input => { calls.push(["challenge", input]); return { token: challenge, expiresAt: "2026-12-30T12:05:00.000Z" }; },
    verifyMfaChallenge: async input => { calls.push(["verify", input]); return { user, mfaVerifiedAt: "2026-12-30T12:00:00.000Z" }; },
    createSession: async input => { calls.push(["session", input]); return { cookieToken: token }; },
    allowAttempt: async () => true,
    ...overrides
  });
  return { handler, calls };
}

test("password phase returns one-time MFA challenge and does not issue a session", async () => {
  const { handler, calls } = service();
  const response = await handler(request({ action: "password", email: "MOD@EXAMPLE.COM", password: "correct horse battery" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { mfaRequired: true, challenge, expiresAt: "2026-12-30T12:05:00.000Z" });
  assert.equal(calls.some(([kind]) => kind === "session"), false);
  assert.equal(calls[0][1].email, "mod@example.com");
});

test("rejects MFA challenges with expiry beyond the five-minute window", async () => {
  const { handler, calls } = service({ createMfaChallenge: async () => ({ token: challenge, expiresAt: "2026-12-30T12:06:00.000Z" }) });
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }));
  assert.equal(response.status, 503);
  assert.equal(calls.some(([kind]) => kind === "session"), false);
});

test("rejects MFA challenges with expiry beyond the five-minute window", async () => {
  const { handler, calls } = service({
    createMfaChallenge: async () => ({ token: challenge, expiresAt: "2026-12-30T12:06:00.000Z" })
  });
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }));
  assert.equal(response.status, 503);
  assert.equal(calls.some(([kind]) => kind === "session"), false);
});

test("successful MFA issues only a Secure HttpOnly SameSite Strict cookie", async () => {
  const { handler, calls } = service();
  const response = await handler(request({ action: "mfa", challenge, code: "123456" }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { authenticated: true, role: "moderator" });
  assert.equal(response.headers.get("set-cookie"), `__Host-pp_admin_session=${token}; Max-Age=28800; Path=/; Secure; HttpOnly; SameSite=Strict`);
  assert.deepEqual(calls.find(([kind]) => kind === "session")[1], {
    userId: user.id, mfaVerifiedAt: "2026-12-30T12:00:00.000Z"
  });
});

test("rejects foreign or missing Origin before any authentication callback", async () => {
  const { handler, calls } = service();
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }, { origin: "https://evil.example" }));
  assert.equal(response.status, 403);
  assert.equal(calls.length, 0);
});

test("rejects non-POST and non-JSON requests", async () => {
  const { handler, calls } = service();
  assert.equal((await handler(request({}, { method: "GET" }))).status, 405);
  assert.equal((await handler(request({ action: "password" }, { contentType: "text/plain" }))).status, 415);
  assert.equal(calls.length, 0);
});

test("rejects a normal active user without a moderator grant", async () => {
  const { handler } = service({ authenticatePassword: async () => ({ ...user, moderatorGrantActive: false }) });
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }));
  assert.equal(response.status, 401);
});

test("rejects missing MFA enrollment and does not create challenge", async () => {
  const { handler, calls } = service({ authenticatePassword: async () => ({ ...user, mfaEnrolled: false }) });
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }));
  assert.equal(response.status, 401);
  assert.equal(calls.some(([kind]) => kind === "challenge"), false);
});

test("rejects future MFA timestamps and never creates session", async () => {
  const { handler, calls } = service({
    verifyMfaChallenge: async () => ({ user, mfaVerifiedAt: "2026-12-30T12:00:01.000Z" })
  });
  const response = await handler(request({ action: "mfa", challenge, code: "123456" }));
  assert.equal(response.status, 401);
  assert.equal(calls.some(([kind]) => kind === "session"), false);
});

test("rejects extra browser-supplied identity fields", async () => {
  const { handler, calls } = service();
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery", userId: user.id, role: "moderator" }));
  assert.equal(response.status, 400);
  assert.equal(calls.length, 0);
});

test("rejects malformed or oversized credentials and MFA input", async () => {
  const { handler, calls } = service();
  assert.equal((await handler(request({ action: "password", email: "bad", password: "1234567890" }))).status, 400);
  assert.equal((await handler(request({ action: "password", email: "mod@example.com", password: "x".repeat(129) }))).status, 400);
  assert.equal((await handler(request({ action: "mfa", challenge: "bad", code: "123456" }))).status, 400);
  assert.equal(calls.length, 0);
});

test("rate limit denial stops password and MFA processing", async () => {
  const { handler, calls } = service({ allowAttempt: async () => false });
  const response = await handler(request({ action: "password", email: "mod@example.com", password: "correct horse battery" }));
  assert.equal(response.status, 429);
  assert.equal(calls.length, 0);
});

test("logout clears the exact host-only cookie", async () => {
  const response = moderatorLogoutResponse();
  assert.equal(response.headers.get("set-cookie"), "__Host-pp_admin_session=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict");
});
