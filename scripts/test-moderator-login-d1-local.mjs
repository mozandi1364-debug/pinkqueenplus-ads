import assert from "node:assert/strict";
import { webcrypto } from "node:crypto";
import { Miniflare } from "miniflare";
import { encryptTotpSecret, generateTotp } from "../auth/totp.mjs";

const origin = "https://pinkqueenplus-ads-preview.pages.dev";
const encryptionKey = "a".repeat(64);
const secret = "JBSWY3DPEHPK3PXP";
const salt = "moderator-test-salt";
const password = "StrongPass!234";
const userId = "local_mod_login_123";
const recoveryCode = "A1B2C3D4E5F60708";

async function sha256(value) {
  const digest = new Uint8Array(await webcrypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function derivePassword(value, passwordSalt) {
  const key = await webcrypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await webcrypto.subtle.deriveBits({ name: "PBKDF2", salt: new TextEncoder().encode(passwordSalt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}

const mf = new Miniflare({
  scriptPath: new URL("../tests/d1-local/moderator-login-worker.mjs", import.meta.url).pathname,
  modules: true,
  compatibilityDate: "2026-08-06",
  d1Databases: { DB: "8a6e9a1f-7c32-4e16-a3d2-8b5a1d6c9e40" },
  bindings: { MFA_ENCRYPTION_KEY: encryptionKey }
});

async function request(path, { method = "POST", body, cookie, requestOrigin = origin } = {}) {
  const headers = { Origin: requestOrigin };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const response = await mf.dispatchFetch("http://localhost" + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const payload = await response.json();
  return { response, payload };
}

try {
  const db = await mf.getD1Database("DB");
  const schema = [
    "CREATE TABLE pp_users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,display_name TEXT NOT NULL,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,status TEXT NOT NULL,email_verified_at TEXT)",
    "CREATE TABLE pp_user_mfa (user_id TEXT PRIMARY KEY REFERENCES pp_users(id),secret_ciphertext TEXT,enabled_at TEXT,last_counter INTEGER NOT NULL DEFAULT -1,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE pp_moderator_access (user_id TEXT PRIMARY KEY REFERENCES pp_users(id),granted_by TEXT NOT NULL,granted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,revoked_at TEXT)",
    "CREATE TABLE pp_moderator_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES pp_users(id),created_at TEXT NOT NULL,expires_at TEXT NOT NULL,mfa_verified_at TEXT NOT NULL,revoked_at TEXT,created_ip_hash TEXT,user_agent_hash TEXT)",
    "CREATE TABLE pp_mfa_challenges (challenge_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES pp_users(id),expires_at TEXT NOT NULL,attempts INTEGER NOT NULL DEFAULT 0,used_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
    "CREATE TABLE pp_mfa_recovery_codes (code_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES pp_users(id),used_at TEXT,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
  ];
  for (const statement of schema) await db.prepare(statement).run();

  const now = new Date().toISOString();
  const encryptedSecret = await encryptTotpSecret(secret, encryptionKey);
  const passwordHash = await derivePassword(password, salt);
  await db.prepare("INSERT INTO pp_users(id,email,display_name,password_salt,password_hash,status,email_verified_at) VALUES(?,?,?,?,?,?,?)")
    .bind(userId, "moderator@example.test", "Local Moderator", salt, passwordHash, "active", now).run();
  await db.prepare("INSERT INTO pp_user_mfa(user_id,secret_ciphertext,enabled_at) VALUES(?,?,?)")
    .bind(userId, encryptedSecret, now).run();
  await db.prepare("INSERT INTO pp_moderator_access(user_id,granted_by) VALUES(?,?)").bind(userId, "local_test_admin").run();
  await db.prepare("INSERT INTO pp_mfa_recovery_codes(code_hash,user_id) VALUES(?,?)").bind(await sha256(recoveryCode), userId).run();

  const noGrantId = "local_user_no_grant_123";
  await db.prepare("INSERT INTO pp_users(id,email,display_name,password_salt,password_hash,status,email_verified_at) VALUES(?,?,?,?,?,?,?)")
    .bind(noGrantId, "ordinary@example.test", "Ordinary User", salt, passwordHash, "active", now).run();
  await db.prepare("INSERT INTO pp_user_mfa(user_id,secret_ciphertext,enabled_at) VALUES(?,?,?)")
    .bind(noGrantId, encryptedSecret, now).run();

  const badPassword = await request("/login", { body: { action: "password", email: "moderator@example.test", password: "WrongPass!234" } });
  assert.equal(badPassword.response.status, 401, "wrong password must be rejected");

  const noGrant = await request("/login", { body: { action: "password", email: "ordinary@example.test", password } });
  assert.equal(noGrant.response.status, 401, "ordinary account without explicit moderator grant must be rejected");

  const wrongOrigin = await request("/login", { body: { action: "password", email: "moderator@example.test", password }, requestOrigin: "https://attacker.example" });
  assert.equal(wrongOrigin.response.status, 403, "cross-origin login must be rejected");

  const passwordStep = await request("/login", { body: { action: "password", email: "moderator@example.test", password } });
  assert.equal(passwordStep.response.status, 200);
  assert.equal(passwordStep.payload.mfaRequired, true);
  assert.match(passwordStep.payload.challenge, /^[a-f0-9]{64}$/);

  const totp = await generateTotp(secret);
  const mfaStep = await request("/login", { body: { action: "mfa", challenge: passwordStep.payload.challenge, code: totp.code } });
  assert.equal(mfaStep.response.status, 200);
  assert.equal(mfaStep.payload.authenticated, true);
  assert.equal(mfaStep.payload.role, "moderator");
  const setCookie = mfaStep.response.headers.get("set-cookie") || "";
  assert.match(setCookie, /HttpOnly/i);
  assert.match(setCookie, /Secure/i);
  assert.match(setCookie, /SameSite=Strict/i);
  const cookie = setCookie.split(";")[0];
  assert.match(cookie, /^__Host-pp_admin_session=[A-Za-z0-9_-]{43}$/);

  const status = await request("/status", { method: "GET", cookie });
  assert.equal(status.response.status, 200);
  assert.equal(status.payload.authenticated, true);
  assert.equal(status.payload.role, "moderator");
  assert.equal(status.payload.reviewerRef, userId);
  assert.equal(JSON.stringify(status.payload).includes(cookie.split("=")[1]), false);

  const replay = await request("/login", { body: { action: "mfa", challenge: passwordStep.payload.challenge, code: totp.code } });
  assert.equal(replay.response.status, 401, "used MFA challenge must not be replayable");

  const logout = await request("/logout", { cookie });
  assert.equal(logout.response.status, 200);
  assert.match(logout.response.headers.get("set-cookie") || "", /Max-Age=0/);
  const afterLogout = await request("/status", { method: "GET", cookie });
  assert.equal(afterLogout.response.status, 401);

  const recoveryPasswordStep = await request("/login", { body: { action: "password", email: "moderator@example.test", password } });
  assert.equal(recoveryPasswordStep.response.status, 200);
  const recoveryStep = await request("/login", { body: { action: "mfa", challenge: recoveryPasswordStep.payload.challenge, code: recoveryCode } });
  assert.equal(recoveryStep.response.status, 200, "unused recovery code should authenticate once");
  const recoveryCookie = (recoveryStep.response.headers.get("set-cookie") || "").split(";")[0];
  const recoveryStatus = await request("/status", { method: "GET", cookie: recoveryCookie });
  assert.equal(recoveryStatus.response.status, 200, "recovery-code session should initially be valid");
  const recoveryReplay = await request("/login", { body: { action: "mfa", challenge: recoveryPasswordStep.payload.challenge, code: recoveryCode } });
  assert.equal(recoveryReplay.response.status, 401, "used recovery code/challenge must not be reusable");

  await db.prepare("UPDATE pp_moderator_access SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=?").bind(userId).run();
  const afterGrantRevocation = await request("/status", { method: "GET", cookie: recoveryCookie });
  assert.equal(afterGrantRevocation.response.status, 401, "revoking moderator grant must invalidate existing sessions immediately");

  console.log("MODERATOR LOGIN MINIFLARE D1 END-TO-END: PASS");
  console.log("Password gate, explicit grant, Origin, TOTP, HttpOnly cookie, status, replay rejection, logout, one-use recovery code, and immediate grant revocation: PASS");
} finally {
  await mf.dispose();
}
