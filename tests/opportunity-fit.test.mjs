import test from "node:test";
import assert from "node:assert/strict";
import { previewOpportunityFit, evaluateOpportunityEligibility } from "../opportunity-fit.mjs";

const opportunity = {
  schema: "pinkqueenplus.opportunity/1.0",
  status: "draft",
  publisher: { displayTitle: "Technology newsletter", country: "India", language: "English", category: "Technology" },
  opportunity: {
    description: "Weekly newsletter for startup founders and software teams.",
    audienceContext: "Readers interested in cloud software and startup operations.",
    formats: ["Newsletter sponsorship"],
    availability: { status: "not_confirmed" }
  },
  evidence: { ownershipReview: "pending_human_review", monthlyReach: { verification: "not_verified" } }
};

test("explains exact term overlap without claiming a semantic AI score", () => {
  const result = previewOpportunityFit(opportunity, "English technology newsletter for startup founders");
  assert.equal(result.status, "draft_fit_preview");
  assert.equal(result.method, "exact_term_overlap_only");
  assert.equal(result.termCoverage.total, 5);
  assert.deepEqual(result.matchedTerms, ["english", "technology", "newsletter", "startup", "founders"].filter(x => ["english","technology","newsletter","startup","founders"].includes(x)));
  assert.equal(result.eligibleForAdvertiserMatching, false);
});

test("keeps unconfirmed availability and pending evidence visible", () => {
  const result = previewOpportunityFit(opportunity, "technology newsletter");
  assert.ok(result.reviewItems.some(item => item.includes("Availability has not been confirmed")));
  assert.ok(result.reviewItems.some(item => item.includes("ownership")));
  assert.ok(result.reviewItems.some(item => item.includes("not independently verified")));
});

test("does not accept an invalid or absent brief", () => {
  assert.equal(previewOpportunityFit({}, "technology").status, "invalid_opportunity");
  assert.equal(previewOpportunityFit(opportunity, "  ").status, "brief_required");
});

test("rejects known sensitive targeting terms instead of matching them", () => {
  const result = previewOpportunityFit(opportunity, "technology for religion targeting");
  assert.equal(result.status, "unsupported_sensitive_targeting");
  assert.deepEqual(result.rejectedTerms, ["religion"]);
  assert.equal(result.eligibleForAdvertiserMatching, false);
});

test("does not convert a draft into approved advertiser inventory", () => {
  const result = previewOpportunityFit(opportunity, "startup software newsletter");
  assert.equal(result.eligibleForAdvertiserMatching, false);
  assert.equal(result.status, "draft_fit_preview");
});

test("requires explicit moderation, ownership, availability and contact consent", () => {
  const result = evaluateOpportunityEligibility(opportunity);
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.some(reason => reason.includes("moderation")));
  assert.ok(result.reasons.some(reason => reason.includes("ownership")));
  assert.ok(result.reasons.some(reason => reason.includes("availability")));
  assert.ok(result.reasons.some(reason => reason.includes("authorized advertiser contact")));
});

test("only an explicitly approved and consented opportunity can pass the matching gate", () => {
  const approved = {
    ...opportunity,
    status: "approved",
    moderation: { status: "approved" },
    evidence: { ownershipReview: "approved", monthlyReach: { verification: "not_verified" } },
    opportunity: { ...opportunity.opportunity, availability: { status: "confirmed" } },
    controls: { advertiserContact: "authorized", automatedPublication: false },
    collaboration: { mode: "direct_between_parties", platformRole: "discovery_and_matching_only" }
  };
  const result = evaluateOpportunityEligibility(approved);
  assert.equal(result.eligible, true);
  assert.deepEqual(result.reasons, []);
});
