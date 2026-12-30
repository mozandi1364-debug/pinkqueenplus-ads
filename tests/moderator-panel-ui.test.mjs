import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const html = readFileSync(new URL("../admin/index.html", import.meta.url), "utf8");
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(match => match[1]);

test("moderator workspace script parses and is a self-contained browser module", () => {
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0]));
  assert.match(html, /name="robots" content="noindex,nofollow"/);
  assert.match(html, /autocomplete="one-time-code"/);
});

test("moderator workspace uses only the named MFA session endpoints", () => {
  for (const route of [
    "/api/admin/moderator/session",
    "/api/admin/moderator/login",
    "/api/admin/moderator/logout",
    "/api/admin/listings",
    "/api/admin/reports"
  ]) assert.ok(html.includes(route), "missing " + route);
  assert.doesNotMatch(html, /X-Admin-Key|localStorage|sessionStorage|document\.cookie/);
});

test("moderation actions are explicit and evidence-gated", () => {
  assert.match(html, /verify-owner/);
  assert.match(html, /owner_verification_status/);
  assert.match(html, /Verify ownership/);
  assert.match(html, /Verify metrics evidence/);
  assert.match(html, /verify-metrics/);
  assert.match(html, /Approve listing/);
  assert.match(html, /clear rejection reason/i);
  assert.match(html, /Mark reviewed/);
  assert.match(html, /Dismiss report/);
  assert.match(html, /noopener noreferrer/);
});
