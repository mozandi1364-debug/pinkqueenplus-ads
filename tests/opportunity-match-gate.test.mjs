import test from "node:test";
import assert from "node:assert/strict";
import { prepareOpportunityMatch } from "../opportunity-match-gate.mjs";
import { buildStructuredOpportunity } from "../publisher-opportunity.mjs";

const now = new Date("2026-12-30T00:00:00.000Z");
const base = {
  schema: "pinkqueenplus.opportunity/1.0",
  status: "approved",
  publisher: { displayTitle: "Cloud founders newsletter", country: "India", language: "English", category: "Technology" },
  opportunity: { description: "Weekly newsletter for cloud founders", audienceContext: "Startup operators", formats: ["Newsletter"], availability: { status: "confirmed", confirmedAt: "2026-12-29T12:00:00.000Z", expiresAt: "2027-01-19T00:00:00.000Z" } },
  evidence: { ownershipOrAuthorityUrl: "https://publisher.example/about", ownershipReview: "approved", ownershipReviewedAt: "2026-12-29T12:00:00.000Z", monthlyReach: { value: 50000, provenance: "publisher_reported", verification: "not_verified" } },
  moderation: { status: "approved", reviewedAt: "2026-12-29T12:00:00.000Z" },
  controls: { advertiserContact: "authorized", automatedPublication: false, automatedOutreach: false },
  marketplacePolicy: { freeMarketplace: true, onlinePayments: false, commissions: false }
};
const criteria = { category: "Technology", country: "India", language: "English", mediaFormat: "Newsletter" };
const run = (opportunity = base, selected = criteria) =>
  prepareOpportunityMatch(opportunity, selected, { now, candidateId: "opaque-candidate-01" });

test("fails closed for publisher drafts and unapproved evidence", () => {
  const result = run({ ...base, status: "draft", moderation: { status: "pending" }, controls: { advertiserContact: "not_authorized", automatedPublication: false } });
  assert.equal(result.eligible, false);
  assert.equal(result.status, "review_required");
});

test("only prepares a candidate after approval, ownership, consent and fresh availability", () => {
  const result = run();
  assert.equal(result.eligible, true);
  assert.equal(result.status, "ready_for_match_preview");
  assert.equal(result.candidate.id, "opaque-candidate-01");
  assert.equal(result.contact, "not_performed");
  assert.equal(result.publication, "not_performed");
  assert.equal("publicEnquiryRoute" in result.candidate, false);
});

test("rejects expired availability and future moderation timestamps", () => {
  const expired = { ...base, opportunity: { ...base.opportunity, availability: { status: "confirmed", confirmedAt: "2026-12-29T12:00:00.000Z", expiresAt: "2026-12-29T23:59:59.000Z" } } };
  assert.equal(run(expired).eligible, false);
  const futureReview = { ...base, moderation: { status: "approved", reviewedAt: "2027-01-01T00:00:00.000Z" } };
  assert.equal(run(futureReview).eligible, false);
});

test("never treats publisher-reported reach as verified or uses it to satisfy a reach floor", () => {
  const result = run();
  assert.equal(result.candidate.monthly_reach, 0);
  assert.equal(result.candidate.metrics_status, "publisher_reported_not_verified");
  const reachRequired = run(base, { ...criteria, minMonthlyReach: 1000 });
  assert.equal(reachRequired.eligible, false);
});

test("keeps all advertiser-selected hard constraints mandatory", () => {
  const result = run(base, { ...criteria, country: "Singapore" });
  assert.equal(result.status, "hard_constraint_mismatch");
  assert.equal(result.eligible, false);
});

test("rejects sensitive or invalid matching criteria", () => {
  const result = run(base, { audienceKeywords: ["religion"] });
  assert.equal(result.status, "invalid_criteria");
  assert.equal(result.eligible, false);
});

test("blocks automated outreach even when all other approval gates pass", () => {
  const automated = { ...base, controls: { ...base.controls, automatedOutreach: true } };
  const result = run(automated);
  assert.equal(result.eligible, false);
  assert.ok(result.reasons.some(reason => reason.includes("Automated outreach")));
});

test("allows a reach floor only when the publisher metric is independently verified", () => {
  const verified = { ...base, evidence: { ...base.evidence, monthlyReach: { value: 50000, provenance: "publisher_reported", verification: "verified", verifiedAt: "2026-12-29T12:00:00.000Z", verificationUrl: "https://publisher.example/analytics-evidence" } } };
  const result = run(verified, { ...criteria, minMonthlyReach: 1000 });
  assert.equal(result.eligible, true);
  assert.equal(result.candidate.monthly_reach, 50000);
  assert.equal(result.candidate.metrics_status, "verified");
});

test("matches any publisher-declared format and explains the selected format", () => {
  const multiFormat = {
    ...base,
    opportunity: { ...base.opportunity, formats: ["Display", "Newsletter", "Podcast"] }
  };
  const result = run(multiFormat, { ...criteria, mediaFormat: "Podcast" });
  assert.equal(result.eligible, true);
  assert.equal(result.candidate.media_format, "Podcast");
  assert.deepEqual(result.candidate.media_formats, ["Display", "Newsletter", "Podcast"]);
  assert.ok(result.match.factors.some(factor => factor.factor === "media_format" && factor.matched === true));
});

test("does not accept an advertiser format absent from the publisher's declared formats", () => {
  const result = run(base, { ...criteria, mediaFormat: "Podcast" });
  assert.equal(result.eligible, false);
  assert.equal(result.status, "hard_constraint_mismatch");
});

test("does not accept missing moderation or ownership evidence even if status fields claim approval", () => {
  const noEvidence = { ...base, evidence: { ...base.evidence, ownershipOrAuthorityUrl: "" } };
  assert.equal(run(noEvidence).eligible, false);
  const noReviewDate = { ...base, moderation: { status: "approved" } };
  assert.equal(run(noReviewDate).eligible, false);
});

test("explains matched and unmatched factors without presenting the score as a probability", () => {
  const result = run();
  assert.equal(result.eligible, true);
  assert.equal(result.explanation.scoreType, "rule_based_fit_score_not_probability");
  assert.match(result.explanation.scoreMeaning, /not a prediction or guarantee/i);
  assert.ok(result.explanation.matchedFactors.some(factor => factor.factor === "country"));
  assert.ok(result.explanation.matchedFactors.some(factor => factor.factor === "media_format"));
  assert.equal(result.explanation.metricsCaveat.includes("unverified"), true);
  assert.equal(result.explanation.scoreMeaning.toLowerCase().includes("probability"), false);
});

test("exposes a readable reason for a missing contextual keyword without hiding hard constraints", () => {
  const result = run(base, { ...criteria, audienceKeywords: ["blockchain"] });
  assert.equal(result.eligible, true);
  assert.ok(result.explanation.unmatchedFactors.some(factor => factor.factor === "contextual_audience"));
  assert.equal(result.match.factors.find(factor => factor.factor === "contextual_audience").detail, "no_contextual_keyword_match");
});

test("requires dated availability confirmation and dated ownership review", () => {
  const noConfirmation = { ...base, opportunity: { ...base.opportunity, availability: { status: "confirmed", expiresAt: "2027-01-19T00:00:00.000Z" } } };
  assert.equal(run(noConfirmation).eligible, false);
  const futureConfirmation = { ...base, opportunity: { ...base.opportunity, availability: { ...base.opportunity.availability, confirmedAt: "2027-01-01T00:00:00.000Z" } } };
  assert.equal(run(futureConfirmation).eligible, false);
  const noOwnershipReviewDate = { ...base, evidence: { ...base.evidence, ownershipReviewedAt: undefined } };
  assert.equal(run(noOwnershipReviewDate).eligible, false);
});

test("does not trust a verified reach label without dated HTTPS verification evidence", () => {
  const unsupported = { ...base, evidence: { ...base.evidence, monthlyReach: { value: 50000, provenance: "publisher_reported", verification: "verified" } } };
  const result = run(unsupported);
  assert.equal(result.eligible, true);
  assert.equal(result.candidate.monthly_reach, 0);
  assert.equal(result.candidate.metrics_status, "publisher_reported_not_verified");
  assert.equal(run(unsupported, { ...criteria, minMonthlyReach: 1000 }).eligible, false);
});

test("rejects malformed or credential-bearing ownership evidence URLs", () => {
  const credentialUrl = { ...base, evidence: { ...base.evidence, ownershipOrAuthorityUrl: "https://user:pass@publisher.example/about" } };
  assert.equal(run(credentialUrl).eligible, false);
  const httpUrl = { ...base, evidence: { ...base.evidence, ownershipOrAuthorityUrl: "http://publisher.example/about" } };
  assert.equal(run(httpUrl).eligible, false);
});

test("rejects malformed non-ISO timestamps", () => {
  const malformed = { ...base, moderation: { status: "approved", reviewedAt: "Dec 29 2026" } };
  assert.equal(run(malformed).eligible, false);
});

test("real publisher coach output remains a draft and cannot enter matching before review", () => {
  const draft = buildStructuredOpportunity({
    title: "Cloud founders newsletter",
    description: "A weekly newsletter covering cloud infrastructure, developer tools, startup operations, and practical engineering insights for technology founders.",
    category: "Technology",
    country: "India",
    contact: "https://publisher.example/contact",
    mediaFormat: "Newsletter",
    language: "English",
    audienceDescription: "Cloud engineers, technology founders, and startup operators interested in infrastructure and developer tools.",
    ownershipEvidenceUrl: "https://publisher.example/about"
  });
  assert.equal(draft.schema, "pinkqueenplus.opportunity/1.0");
  assert.equal(draft.status, "draft");
  assert.equal(draft.opportunity.availability.status, "not_confirmed");
  assert.equal(draft.evidence.ownershipReview, "pending_human_review");
  const result = run(draft);
  assert.equal(result.eligible, false);
  assert.equal(result.status, "review_required");
  assert.equal(result.contact, undefined);
  assert.equal(result.publication, undefined);
});
