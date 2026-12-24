import test from "node:test";
import assert from "node:assert/strict";
import { runOutreachSpecialists, languageAgent, qualityGate } from "../outreach/email-specialists.mjs";

test("explicit Persian preference selects Persian without guessing from name", () => {
  assert.equal(languageAgent({ businessName: "Example", preferredLanguage: "fa" }).language, "fa");
  assert.equal(languageAgent({ businessName: "علی" }).needsHumanReview, true);
});

test("unknown permission and suppressed contacts cannot pass quality gate", () => {
  const result = runOutreachSpecialists({ businessName: "Example", email: "hello@example.com", preferredLanguage: "en", permissionBasis: "unknown", suppressionStatus: "opted_out", industry: "publishing", verifiedBusinessContext: ["English site"] });
  assert.notEqual(result.quality.status, "passed_to_human_approval_only");
  assert.ok(result.quality.blockers.includes("permission_basis_not_cleared"));
  assert.ok(result.quality.blockers.includes("contact_suppressed"));
  assert.equal(result.quality.maySendAutomatically, false);
});

test("approved evidence can only reach human approval, never automatic dispatch", () => {
  const result = runOutreachSpecialists({ businessName: "Example Ltd", email: "hello@example.com", preferredLanguage: "en", permissionBasis: "explicit_opt_in", suppressionStatus: "clear", industry: "publishing", businessDescription: "Publisher", verifiedBusinessContext: ["Business states it prefers formal contact"], verifiedLocalMarketFacts: ["Fact supplied with source URL"], publicBusinessCopy: "Kind regards" });
  assert.equal(result.draft.status, "drafted");
  assert.equal(result.quality.status, "passed_to_human_approval_only");
  assert.equal(result.dispatch, "disabled_human_approval_required");
  assert.equal(result.quality.maySendAutomatically, false);
});
