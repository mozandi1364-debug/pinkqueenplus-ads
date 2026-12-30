import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("public outreach route stays restricted while the moderator workspace requires password and MFA", () => {
  const html = readFileSync(new URL("../admin/outreach.html", import.meta.url), "utf8");
  const index = readFileSync(new URL("../admin/index.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(html, /Restricted workspace/);
  assert.match(html, /not served from this public website/i);
  assert.doesNotMatch(html, /<script|Admin key|Moderator console|Load pending submissions/i);
  assert.match(index, /name="robots" content="noindex,nofollow"/);
  assert.match(index, /Moderator sign in/);
  assert.match(index, /action:"password"/);
  assert.match(index, /action:"mfa"/);
  assert.match(index, /credentials:"same-origin"/);
  assert.match(index, /api\/admin\/moderator\/session/);
  assert.doesNotMatch(index, /localStorage|sessionStorage|X-Admin-Key|Admin key/i);
  assert.match(worker, /outreach_single_send/);
  assert.match(worker, /human_approval_status !== "approved"/);
  assert.match(worker, /suppression_status !== "clear"/);
});
