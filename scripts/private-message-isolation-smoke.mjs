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
  { email: `isolation-a-${stamp}@example.invalid`, password: `${randomUUID()}Aa1!`, displayName: "Isolation Test A", role: "advertiser" },
  { email: `isolation-b-${stamp}@example.invalid`, password: `${randomUUID()}Bb2!`, displayName: "Isolation Test B", role: "publisher" },
  { email: `isolation-b-${randomUUID()}@example.invalid`, password: `${randomUUID()}Cc3!`, displayName: "Isolation Test C", role: "publisher" }
];
const tokens = [];
try {
  for (const account of accounts) {
    console.log(JSON.stringify({ stage: "register_test_account", email: account.email }));
    const registered = await call("/api/register", { method: "POST", body: account });
    console.log(JSON.stringify({ stage: "register_result", email: account.email, status: registered.status, error: registered.body?.error || null }));
    assert.equal(registered.status, 201, JSON.stringify(registered.body));
    const issued = await call("/__test/issue-auth-token", { method: "POST", body: { email: account.email, purpose: "verify_email" } });
    assert.equal(issued.status, 200, JSON.stringify(issued.body));
    const verified = await call("/api/auth/verify-email", { method: "POST", body: { token: issued.body.token } });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    const login = await call("/api/login", { method: "POST", body: { email: account.email, password: account.password } });
    assert.equal(login.status, 200, JSON.stringify(login.body));
    tokens.push(login.body.token);
  }

  const listingData = {
    title: "TEST ONLY — private message isolation",
    description: "Temporary staging fixture. Not a real advertising offer.",
    category: "Technology",
    country: "Germany",
    city: "Hamburg",
    contact: "staging@example.invalid",
    mediaFormat: "Website banner",
    language: "English",
    audienceDescription: "Test-only fixture; no audience claims.",
    pricingModel: "negotiable"
  };
  const created = await call("/api/listings", { method: "POST", token: tokens[1], body: listingData });
  assert.equal(created.status, 201, JSON.stringify(created.body));
  const listingId = created.body.listing.id;

  const activated = await call("/__test/activate-listing", {
    method: "POST",
    body: { email: accounts[1].email, listingId }
  });
  assert.equal(activated.status, 200, JSON.stringify(activated.body));

  const opened = await call("/api/conversations", {
    method: "POST", token: tokens[0], body: { listingId }
  });
  assert.equal(opened.status, 201, JSON.stringify(opened.body));
  const conversationId = opened.body.conversation.id;
  const marker = `message-check-${stamp}`;

  const sent = await call(`/api/conversations/${conversationId}/messages`, {
    method: "POST", token: tokens[0], body: { body: marker }
  });
  assert.equal(sent.status, 201, JSON.stringify(sent.body));

  const [readA, readB, listA, listB, listC, readC, writeC] = await Promise.all([
    call(`/api/conversations/${conversationId}/messages`, { token: tokens[0] }),
    call(`/api/conversations/${conversationId}/messages`, { token: tokens[1] }),
    call("/api/conversations", { token: tokens[0] }),
    call("/api/conversations", { token: tokens[1] }),
    call("/api/conversations", { token: tokens[2] }),
    call(`/api/conversations/${conversationId}/messages`, { token: tokens[2] }),
    call(`/api/conversations/${conversationId}/messages`, { method: "POST", token: tokens[2], body: { body: "should-not-be-saved" } })
  ]);

  assert.equal(readA.status, 200);
  assert.equal(readB.status, 200);
  assert.ok(readA.body.messages.some(item => item.body === marker));
  assert.ok(readB.body.messages.some(item => item.body === marker));
  assert.ok(listA.body.conversations.some(item => item.id === conversationId));
  assert.ok(listB.body.conversations.some(item => item.id === conversationId));
  assert.equal(listC.status, 200);
  assert.ok(!listC.body.conversations.some(item => item.id === conversationId));
  assert.equal(readC.status, 404, JSON.stringify(readC.body));
  assert.equal(writeC.status, 404, JSON.stringify(writeC.body));

  console.log(JSON.stringify({
    result: "PASS",
    accounts: 3,
    participantsCanRead: true,
    conversationHiddenFromNonParticipant: true,
    nonParticipantReadAndSendRejected: true
  }));
} finally {
  for (const token of tokens) await call("/api/logout", { method: "POST", token }).catch(() => {});
  for (const account of accounts) {
    await call("/__test/cleanup-auth-account", { method: "POST", body: { email: account.email } })
      .catch(error => console.error(JSON.stringify({ cleanup: "failed", message: String(error?.message || error) })));
  }
}
