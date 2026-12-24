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
const tokens = [];
try {
  console.log(JSON.stringify({ stage: "register_account_a" }));
  console.log(JSON.stringify({ stage: "register_account_a" }));
  const a = await call("/api/register", { method: "POST", body: accounts[0] });
  assert.equal(a.status, 201, JSON.stringify(a.body));
  tokens.push(a.body.token);
  console.log(JSON.stringify({ stage: "register_account_b" }));
  console.log(JSON.stringify({ stage: "register_account_b" }));
  const b = await call("/api/register", { method: "POST", body: accounts[1] });
  assert.equal(b.status, 201, JSON.stringify(b.body));
  tokens.push(b.body.token);
  const listing = label => ({ title: `TEST ONLY — ${label}`, description: "Temporary isolated staging record; not a real offer.", category: "Technology", country: "Germany", city: "Hamburg", contact: "staging@example.invalid", mediaFormat: "Website banner", language: "English", audienceDescription: "Test-only; no audience or reach claims.", pricingModel: "negotiable" });
  console.log(JSON.stringify({ stage: "create_listing_a" }));
  console.log(JSON.stringify({ stage: "create_listing_a" }));
  const la = await call("/api/listings", { method: "POST", token: tokens[0], body: listing("Account A") });
  assert.equal(la.status, 201, JSON.stringify(la.body));
  console.log(JSON.stringify({ stage: "create_listing_b" }));
  console.log(JSON.stringify({ stage: "create_listing_b" }));
  const lb = await call("/api/listings", { method: "POST", token: tokens[1], body: listing("Account B") });
  assert.equal(lb.status, 201, JSON.stringify(lb.body));
  console.log(JSON.stringify({ stage: "verify_listing_isolation" }));
  const [mineA, mineB] = await Promise.all([call("/api/my/listings", { token: tokens[0] }), call("/api/my/listings", { token: tokens[1] })]);
  assert.equal(mineA.status, 200); assert.equal(mineB.status, 200);
  assert.deepEqual(mineA.body.listings.map(x => x.id), [la.body.listing.id]);
  assert.deepEqual(mineB.body.listings.map(x => x.id), [lb.body.listing.id]);
  assert.ok(!mineA.body.listings.some(x => x.id === lb.body.listing.id));
  assert.ok(!mineB.body.listings.some(x => x.id === la.body.listing.id));
  console.log(JSON.stringify({ stage: "verify_sessions_and_anonymous_denial" }));
  const [meA, meB, anonymous] = await Promise.all([call("/api/me", { token: tokens[0] }), call("/api/me", { token: tokens[1] }), call("/api/my/listings")]);
  assert.equal(meA.body.user.id, a.body.user.id); assert.equal(meB.body.user.id, b.body.user.id);
  assert.equal(anonymous.status, 401);
  console.log(JSON.stringify({ result: "PASS", accounts: 2, listings: 2, eachAccountSeesOnlyItsOwnListing: true, anonymousPrivateAccessDenied: true }));
} finally {
  for (const token of tokens) await call("/api/logout", { method: "POST", token }).catch(() => {});
}
