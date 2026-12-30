import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("listing and report moderation routes require named moderator session with recent MFA", async () => {
  const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const guard = worker.slice(worker.indexOf('if (path.startsWith("/api/admin/"))'), worker.indexOf('if (path === "/api/admin/gmail-test"'));
  assert.match(guard, /isModerationRoute/);
  assert.match(guard, /createD1ModeratorSessionStore\(env\.DB\)/);
  assert.match(guard, /createNamedModeratorSessionAuthenticator/);
  assert.match(guard, /authenticateModerator\(request\)/);
  assert.match(guard, /Named moderator session with recent MFA is required/);
  assert.match(guard, /else \{/);
  assert.match(guard, /X-Admin-Key/);
});

test("every sensitive moderation endpoint is classified for named-session authorization", async () => {
  const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const guardStart = worker.indexOf("const isModerationRoute");
  const guardEnd = worker.indexOf("const adminLimit", guardStart);
  const classification = worker.slice(guardStart, guardEnd);
  for (const route of [
    'path === "/api/admin/listings"',
    'path === "/api/admin/reports"',
    "verify-owner|verify-metrics|approve|reject",
    "review|dismiss",
    "suspend|restore"
  ]) assert.ok(classification.includes(route), "Missing moderation route class: " + route);
});

test("moderation audit events record the authenticated individual reviewer, not a shared key label", async () => {
  const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  for (const action of ["listing.owner_verified", "listing.metrics_evidence_verified", '"listing." + status', '"listing.report_"+status', '"user."+status']) {
    const index = worker.indexOf(action);
    assert.ok(index >= 0, "Missing audit action " + action);
    const snippet = worker.slice(Math.max(0, index - 240), index + 100);
    assert.match(snippet, /reviewerIdentity\.ref/);
  }
  assert.doesNotMatch(worker, /"moderator-key","(?:listing\.(?:owner_verified|metrics_evidence_verified|report_)|user\.)/);
  assert.doesNotMatch(worker, /owner_verified_by='moderator-key'/);
  assert.ok(worker.includes("owner_verified_by=?,updated_at="));
  assert.ok(worker.includes(".bind(method,body.note.trim(),reviewerIdentity.ref,ownerVerifyMatch[1])"));
});


test("moderator route classifier contains only valid predicates and is terminated before admin guard", async () => {
  const worker = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const start = worker.indexOf("const isModerationRoute");
  const end = worker.indexOf("const adminLimit", start);
  assert.ok(start >= 0 && end > start, "moderator classifier must be present");
  const classifier = worker.slice(start, end);
  assert.match(classifier, /const isModerationRoute =[\s\S]*\/\(\?:review\|dismiss\)\$\/\.test\(path\) && request\.method === "POST"\)\s*;/);
  assert.doesNotMatch(classifier, /const (?:userMatch|reportMatch)|if\s*\(/);
  assert.match(worker, /const userMatch = path\.match\(\/\^\\\\\/api\\\\\/admin\\\\\/users/);
  assert.match(worker, /const reportMatch = path\.match\(\/\^\\\\\/api\\\\\/admin\\\\\/reports/);
});

test("representative moderation paths match only their intended route patterns", () => {
  const user = /^\/api\/admin\/users\/[a-f0-9]+\/(?:suspend|restore)$/;
  const listing = /^\/api\/admin\/listings\/[a-f0-9]+\/(?:verify-owner|verify-metrics|approve|reject)$/;
  const report = /^\/api\/admin\/reports\/[a-f0-9]+\/(?:review|dismiss)$/;
  assert.equal(user.test("/api/admin/users/0123456789abcdef/suspend"), true);
  assert.equal(user.test("/api/admin/users/0123456789abcdef/restore"), true);
  assert.equal(listing.test("/api/admin/listings/0123456789abcdef/approve"), true);
  assert.equal(listing.test("/api/admin/listings/0123456789abcdef/verify-owner"), true);
  assert.equal(report.test("/api/admin/reports/0123456789abcdef/review"), true);
  assert.equal(report.test("/api/admin/reports/0123456789abcdef/dismiss"), true);
  assert.equal(user.test("/api/admin/users/not-a-hex-id/suspend"), false);
  assert.equal(listing.test("/api/admin/listings/0123456789abcdef/delete"), false);
  assert.equal(report.test("/api/admin/reports/0123456789abcdef/approve"), false);
});
