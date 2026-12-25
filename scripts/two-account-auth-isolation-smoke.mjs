import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const base = (process.env.STAGING_API_URL || "").replace(/\/$/, "");
if (!base) throw new Error("STAGING_API_URL is required");
async function call(path, { method = "GET", token, body } = {}) {
  const headers = { accept: "application/json" };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  const response = await fetch(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}
const stamp = randomUUID();
const accounts = [
  { email: `isolation-a-${stamp}@example.invalid`, password: `${randomUUID()}Aa1!`, displayName: "Isolation Test A", role: "publisher" },
  { email: `isolation-b-${stamp}@example.invalid`, password: `${randomUUID()}Bb2!`, displayName: "Isolation Test B", role: "publisher" }
];
const tokens = [], userIds = [], listingIds = [];
try {
  console.log(JSON.stringify({ stage: "register_two_unverified_accounts" }));
  const a = await call("/api/register", { method: "POST", body: accounts[0] });
  const b = await call("/api/register", { method: "POST", body: accounts[1] });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  assert.equal(b.status, 201, JSON.stringify(b.body));
  assert.equal(a.body.verificationRequired, true);
  assert.equal(b.body.verificationRequired, true);

  const issue = async (email, purpose) => {
    const r = await call("/__test/issue-auth-token", { method: "POST", body: { email, purpose } });
    assert.equal(r.status, 200, JSON.stringify(r.body));
    return r.body.token;
  };
  console.log(JSON.stringify({ stage: "verify_both_email_addresses" }));
  for (const account of accounts) {
    const token = await issue(account.email, "verify_email");
    const verified = await call("/api/auth/verify-email", { method: "POST", body: { token } });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.equal(verified.body.verified, true);
    assert.equal(verified.body.signInRequired, true);
    assert.equal("token" in verified.body, false, "Email verification must not create a session");
    const login = await call("/api/login", { method: "POST", body: { email: account.email, password: account.password } });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    assert.ok(login.body.token);
    tokens.push(login.body.token);
    userIds.push(login.body.user.id);
  }
  assert.notEqual(userIds[0], userIds[1]);

  console.log(JSON.stringify({ stage: "test_password_reset_and_session_revocation" }));
  const resetToken = await issue(accounts[0].email, "password_reset");
  const newPassword = `${randomUUID()}Cc3!`;
  const reset = await call("/api/auth/reset-password", { method: "POST", body: { token: resetToken, password: newPassword } });
  assert.equal(reset.status, 200, JSON.stringify(reset.body));
  const revoked = await call("/api/me", { token: tokens[0] });
  assert.equal(revoked.status, 401);
  const oldLogin = await call("/api/login", { method: "POST", body: { email: accounts[0].email, password: accounts[0].password } });
  assert.equal(oldLogin.status, 401);
  const newLogin = await call("/api/login", { method: "POST", body: { email: accounts[0].email, password: newPassword } });
  assert.equal(newLogin.status, 200, JSON.stringify(newLogin.body));
  tokens[0] = newLogin.body.token;
  const replay = await call("/api/auth/reset-password", { method: "POST", body: { token: resetToken, password: `${randomUUID()}Dd4!` } });
  assert.equal(replay.status, 400);

  const listing = label => ({ title: `TEST ONLY — ${label}`, description: "Temporary isolated staging record; not a real offer.", category: "Technology", country: "Germany", city: "Hamburg", contact: "staging@example.invalid", mediaFormat: "Website banner", language: "English", audienceDescription: "Test-only; no audience or reach claims.", pricingModel: "negotiable" });
  console.log(JSON.stringify({ stage: "create_two_private_listings" }));
  const la = await call("/api/listings", { method: "POST", token: tokens[0], body: listing("Account A") });
  const lb = await call("/api/listings", { method: "POST", token: tokens[1], body: listing("Account B") });
  assert.equal(la.status, 201, JSON.stringify(la.body));
  assert.equal(lb.status, 201, JSON.stringify(lb.body));
  listingIds.push(la.body.listing.id, lb.body.listing.id);

  console.log(JSON.stringify({ stage: "verify_account_isolation" }));
  const [mineA, mineB, meA, meB, anonymous] = await Promise.all([
    call("/api/my/listings", { token: tokens[0] }),
    call("/api/my/listings", { token: tokens[1] }),
    call("/api/me", { token: tokens[0] }),
    call("/api/me", { token: tokens[1] }),
    call("/api/my/listings")
  ]);
  assert.equal(mineA.status, 200); assert.equal(mineB.status, 200);
  assert.deepEqual(mineA.body.listings.map(x => x.id), [la.body.listing.id]);
  assert.deepEqual(mineB.body.listings.map(x => x.id), [lb.body.listing.id]);
  assert.ok(!mineA.body.listings.some(x => x.id === lb.body.listing.id));
  assert.ok(!mineB.body.listings.some(x => x.id === la.body.listing.id));
  assert.equal(meA.body.user.id, userIds[0]); assert.equal(meB.body.user.id, userIds[1]);
  assert.equal(anonymous.status, 401);
  console.log(JSON.stringify({ result: "PASS", accounts: 2, listings: 2, emailVerification: true, passwordResetAndSessionRevocation: true, eachAccountSeesOnlyItsOwnListing: true, anonymousPrivateAccessDenied: true }));
} finally {
  for (const token of tokens) await call("/api/logout", { method: "POST", token }).catch(() => {});
  for (const account of accounts) {
    await call("/__test/cleanup-auth-account", { method: "POST", body: { email: account.email } })
      .catch(error => console.error(JSON.stringify({ cleanup: "failed", account: account.email, message: String(error?.message || error) })));
  }
}
