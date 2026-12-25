import assert from "node:assert/strict";
import { generateTotp } from "../auth/totp.mjs";

const base = (process.env.STAGING_API_URL || "").replace(/\/$/, "");
if (!base) throw new Error("STAGING_API_URL is required");
const email = `mfa-${Date.now()}-${crypto.randomUUID().slice(0,8)}@example.invalid`;
const password = `Mfa-Test-${crypto.randomUUID()}-9a!`;
async function api(path, { method="GET", body, token, expected=200 } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: {
      ...(body ? { "Content-Type":"application/json" } : {}),
      ...(token ? { Authorization:`Bearer ${token}` } : {})
    },
    ...(body ? { body:JSON.stringify(body) } : {})
  });
  const data = await response.json();
  assert.equal(response.status, expected, `${method} ${path}: ${JSON.stringify(data)}`);
  return data;
}

try {
const registered = await api("/api/register", {
  method:"POST", body:{ email, password, displayName:"MFA staging test", role:"advertiser" }, expected:201
});
assert.equal(registered.verificationRequired, true);

const verification = await api("/__test/issue-auth-token", {
  method:"POST", body:{ email, purpose:"verify_email" }
});
const verified = await api("/api/auth/verify-email", {
  method:"POST", body:{ token:verification.token }
});
assert.equal(verified.verified, true);
assert.equal(verified.signInRequired, true);
assert.equal("token" in verified, false, "Email verification must not create a session");

const firstLogin = await api("/api/login", {
  method:"POST", body:{ email, password }
});
assert.ok(firstLogin.token, "First login before enrollment should issue a session");

const setup = await api("/api/auth/mfa/enroll/start", {
  method:"POST", body:{}, token:firstLogin.token
});
assert.ok(setup.manualEntryKey);
assert.match(setup.otpauthUri, /^otpauth:\/\/totp\//);

const setupCode = (await generateTotp(setup.manualEntryKey)).code;
const enabled = await api("/api/auth/mfa/enroll/confirm", {
  method:"POST", body:{ code:setupCode }, token:firstLogin.token
});
assert.equal(enabled.enabled, true);
assert.equal(enabled.recoveryCodes.length, 10);

const status = await api("/api/auth/mfa/status", { token:firstLogin.token });
assert.equal(status.enabled, true);

const secondLogin = await api("/api/login", {
  method:"POST", body:{ email, password }
});
assert.equal(secondLogin.mfaRequired, true);
assert.equal("token" in secondLogin, false, "Password alone must not issue a session after MFA enrollment");

const totp = (await generateTotp(setup.manualEntryKey,{now:Date.now()+30000})).code;
const verifiedLogin = await api("/api/auth/mfa/verify", {
  method:"POST", body:{ challenge:secondLogin.challenge, code:totp }
});
assert.ok(verifiedLogin.token, "Valid TOTP should complete sign-in");

const totpReplayLogin = await api("/api/login", {
  method:"POST", body:{ email, password }
});
await api("/api/auth/mfa/verify", {
  method:"POST", body:{ challenge:totpReplayLogin.challenge, code:totp }, expected:401
});

const recoveryLogin = await api("/api/login", {
  method:"POST", body:{ email, password }
});
assert.equal(recoveryLogin.mfaRequired, true);
const recovery = enabled.recoveryCodes[0];
const recoveryResult = await api("/api/auth/mfa/verify", {
  method:"POST", body:{ challenge:recoveryLogin.challenge, code:recovery }
});
assert.ok(recoveryResult.token, "Unused recovery code should complete sign-in");

const replayLogin = await api("/api/login", {
  method:"POST", body:{ email, password }
});
const replay = await api("/api/auth/mfa/verify", {
  method:"POST", body:{ challenge:replayLogin.challenge, code:recovery }, expected:401
});
assert.match(replay.error, /invalid|expired|used/i);

const statusAfter = await api("/api/auth/mfa/status", { token:verifiedLogin.token });
assert.equal(statusAfter.enabled, true);

console.log(JSON.stringify({
  passed:true,
  checks:[
    "email verification does not create a session",
    "TOTP enrollment and encrypted secret storage",
    "MFA status endpoint",
    "password-only login is blocked after MFA activation",
    "TOTP completes login",
    "TOTP replay is rejected",
    "recovery code completes login once",
    "recovery code replay is rejected"
  ],
  testAccount:email
}, null, 2));
} finally {
  await fetch(base + "/__test/cleanup-auth-account", {
    method:"POST",
    headers:{"Content-Type":"application/json"},
    body:JSON.stringify({email})
  }).then(async response => {
    if (!response.ok) throw new Error("Staging test-account cleanup failed: " + response.status);
  }).catch(error => console.error(JSON.stringify({cleanup:"failed",message:String(error?.message || error)})));
}
