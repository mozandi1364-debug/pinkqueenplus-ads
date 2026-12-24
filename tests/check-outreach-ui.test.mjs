import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

test("admin outreach page has syntactically valid inline JavaScript and no auto-send code", () => {
  const html = readFileSync(new URL("../admin/outreach.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(x => x[1]);
  assert.equal(scripts.length, 1);
  assert.doesNotThrow(() => new vm.Script(scripts[0]));
  assert.match(html, /Automatic sending is disabled/i);
  assert.match(scripts[0], /dispatch|Automatic sending/);
  assert.doesNotMatch(scripts[0], /localStorage|sessionStorage/);
  assert.match(html, /Send this one approved email/);
  assert.match(worker, /outreach_single_send/);
  assert.match(worker, /human_approval_status !== "approved"/);
  assert.match(worker, /suppression_status !== "clear"/);
});
