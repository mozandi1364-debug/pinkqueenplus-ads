import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  generateCapabilitySection,
  generateTrustPage,
  validateCapabilityRegistry
} from "../scripts/generate-trust-capabilities.mjs";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("Trust page is generated from every capability in the public registry", async () => {
  const registry = JSON.parse(await read("../status/capabilities.json"));
  const trust = await read("../trust/index.html");
  const generated = generateTrustPage(trust, registry);

  assert.doesNotMatch(generated, /Generated during the site build/);
  assert.doesNotMatch(generated, /Platform capability note:/);
  assert.match(generated, new RegExp(`Registry revision ${registry.revision}`));
  assert.match(generated, new RegExp(`Reviewed ${registry.reviewedAt}`));

  for (const item of registry.capabilities) {
    assert.match(generated, new RegExp(item.name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(generated, new RegExp(item.state.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  assert.doesNotMatch(generated, /GMAIL_BRIDGE_SECRET|admin key|token=|password_hash/i);
});

test("generated capability HTML escapes registry text and rejects incomplete registry records", () => {
  const registry = {
    revision: "test-1",
    reviewedAt: "2026-12-26",
    capabilities: [{
      name: "<script>Mailer",
      state: "Available",
      note: "A & < B"
    }]
  };
  const section = generateCapabilitySection(registry);

  assert.match(section, /&lt;script&gt;Mailer/);
  assert.match(section, /A &amp; &lt; B/);
  assert.doesNotMatch(section, /<script>/);
  assert.throws(
    () => validateCapabilityRegistry({ revision: "test", reviewedAt: "2026-12-26", capabilities: [{ name: "Missing state", state: "", note: "No" }] }),
    /requires a non-empty state/
  );
});

test("Trust capability claims remain consistent with the registry", async () => {
  const registry = JSON.parse(await read("../status/capabilities.json"));
  const trust = await read("../trust/index.html");
  const get = name => registry.capabilities.find(item => item.name === name);

  const mfa = get("Multi-factor authentication (MFA)");
  assert.ok(mfa);
  assert.match(trust, /MFA\) is available through optional authenticator-app enrollment/);
  assert.match(mfa.state, /Available/);
  assert.match(mfa.note, /not automatically enabled/);

  const email = get("Email verification");
  const recovery = get("Password recovery");
  assert.ok(email && recovery);
  assert.match(trust, /Email verification and email-based password recovery flows are implemented/);
  assert.match(trust, /depends on the configured outbound email bridge delivering the message/);
  assert.match(email.note, /delivery-dependent|configured outbound email bridge/);
  assert.match(recovery.note, /delivery is not guaranteed|successful delivery/);

  const payment = get("Payment processing");
  assert.ok(payment);
  assert.match(payment.state, /Disabled by design/);
  assert.match(trust, /does not sell advertising positions[\s\S]*or process payments/);
  assert.doesNotMatch(trust, /escrow and payment processing are available|payment processing is available/i);

  const semantic = get("Multilingual semantic publisher matching");
  assert.ok(semantic);
  assert.match(trust, /strict daily free inference budget/);
  assert.match(trust, /falls back to the explainable rules-based score/);
  assert.match(semantic.note, /500 estimated-neuron daily budget/);
  assert.match(semantic.note, /rules-only fallback/);
});
