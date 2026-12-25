import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("public admin outreach route is disabled while server-side approval gates remain", () => {
  const html = readFileSync(new URL("../admin/outreach.html", import.meta.url), "utf8");
  const index = readFileSync(new URL("../admin/index.html", import.meta.url), "utf8");
  const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  for (const page of [html, index]) {
    assert.match(page, /Restricted workspace/);
    assert.match(page, /not served from this public website/i);
    assert.doesNotMatch(page, /<script|Admin key|Moderator console|Load pending submissions/i);
  }
  assert.match(worker, /outreach_single_send/);
  assert.match(worker, /human_approval_status !== "approved"/);
  assert.match(worker, /suppression_status !== "clear"/);
});
