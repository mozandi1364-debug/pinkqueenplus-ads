import test from "node:test";
import assert from "node:assert/strict";
import { sendTransactionalEmail } from "../worker.js";

test("transactional mail uses the private Gmail bridge with a plain-text payload", async () => {
  let captured;
  const result = await sendTransactionalEmail(
    { GMAIL_BRIDGE_URL: "https://bridge.example/exec", GMAIL_BRIDGE_SECRET: "test-secret" },
    { to: "qa@example.invalid", subject: "Verify address", text: "Open the verification link." },
    async (url, init) => {
      captured = { url, body: JSON.parse(init.body), headers: init.headers };
      return new Response(JSON.stringify({ ok: true, accepted: true }), { status: 200 });
    }
  );
  assert.deepEqual(result, { ok: true });
  assert.equal(captured.url, "https://bridge.example/exec");
  assert.deepEqual(captured.body, { action: "send", secret: "test-secret", to: "qa@example.invalid", subject: "Verify address", text: "Open the verification link." });
});

test("transactional mail fails closed when bridge configuration is missing", async () => {
  let called = false;
  const result = await sendTransactionalEmail({}, { to: "qa@example.invalid", subject: "x", text: "y" }, async () => { called = true; });
  assert.deepEqual(result, { ok: false, reason: "bridge_unavailable" });
  assert.equal(called, false);
});

test("transactional mail rejects a bridge response that did not accept the message", async () => {
  const result = await sendTransactionalEmail(
    { GMAIL_BRIDGE_URL: "https://bridge.example/exec", GMAIL_BRIDGE_SECRET: "test-secret" },
    { to: "qa@example.invalid", subject: "Verify", text: "Text" },
    async () => new Response(JSON.stringify({ ok: false, error: "gmail_daily_quota_exhausted" }), { status: 200 })
  );
  assert.deepEqual(result, { ok: false, reason: "gmail_daily_quota_exhausted" });
});
