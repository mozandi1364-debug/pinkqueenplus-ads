import test from "node:test";
import assert from "node:assert/strict";
import { runOutreachSpecialists, languageAgent, cultureContextAgent, localMarketAgent, communicationStyleAgent, ethicalPersuasionAgent } from "../outreach/email-specialists.mjs";

test("language selection uses explicit preference first and never a person's name", () => {
  assert.equal(languageAgent({ preferredLanguage: "fa" }).language, "fa");
  assert.equal(languageAgent({ businessName: "علی رضایی" }).status, "needs_review");
  assert.equal(languageAgent({ preferredLanguage: "de" }).status, "unsupported");
});

test("language can use verified website text script when no preference exists", () => {
  assert.equal(languageAgent({ verifiedWebsiteText: "این یک متن فارسی برای معرفی کسب و کار است" }).language, "fa");
  assert.equal(languageAgent({ verifiedWebsiteText: "This is a verified English business description and contact page" }).language, "en");
});

test("cultural and market agents require sourced, recent evidence and never infer from country", () => {
  const now = Date.now();
  const recent = new Date(now - 3 * 86400000).toISOString();
  const culture = cultureContextAgent({ countryCode: "NL", culturalBusinessNotes: [{ claim: "Company requests formal written proposals", sourceUrl: "https://example.com/about", observedAt: recent }] });
  assert.equal(culture.communicationGuidance.length, 1);
  assert.equal(culture.status, "evidence_found_review_required");
  assert.equal(culture.rule.includes("Never infer culture"), true);
  const market = localMarketAgent({ countryCode: "NL" });
  assert.equal(market.status, "insufficient_evidence");
});

test("communication style only uses visible business copy and stays neutral when ambiguous", () => {
  assert.equal(communicationStyleAgent({ publicBusinessCopy: "Kind regards, contact our team" }).style, "formal_professional");
  assert.equal(communicationStyleAgent({}).personalizationAllowed, false);
});

test("unknown permission and opted-out contact are blocked", () => {
  const result = runOutreachSpecialists({ businessName: "Example", email: "hello@example.com", preferredLanguage: "en", permissionBasis: "unknown", suppressionStatus: "opted_out", industry: "publishing", businessDescription: "Publisher", senderIdentityVerified: true, jurisdictionReview: "cleared" });
  assert.ok(result.quality.blockers.includes("permission_basis_not_cleared"));
  assert.ok(result.quality.blockers.includes("contact_suppressed"));
  assert.equal(result.quality.maySendAutomatically, false);
});

test("eligible draft still requires human approval and never dispatches", () => {
  const result = runOutreachSpecialists({
    businessName: "Example Publisher",
    email: "hello@example.com",
    preferredLanguage: "en",
    permissionBasis: "explicit_opt_in",
    suppressionStatus: "clear",
    industry: "publishing",
    businessDescription: "Publisher of industry newsletters",
    senderIdentityVerified: true,
    jurisdictionReview: "cleared",
    marketplaceUrl: "https://example.com/marketplace"
  });
  assert.equal(result.draft.status, "drafted");
  assert.equal(result.quality.status, "eligible_for_human_approval");
  assert.equal(result.quality.maySendAutomatically, false);
  assert.equal(result.dispatch, "disabled_human_approval_required");
  assert.ok(result.draft.body.includes("Example Publisher"));
});

test("draft uses observed formal style and only approved source claims", () => {
  const recent = new Date(Date.now() - 86400000).toISOString();
  const result = runOutreachSpecialists({
    businessName: "Formal Publisher",
    email: "hello@example.com",
    preferredLanguage: "en",
    permissionBasis: "explicit_opt_in",
    suppressionStatus: "clear",
    industry: "publishing",
    businessDescription: "Publisher of trade newsletters",
    publicBusinessCopy: "Kind regards, contact our editorial office",
    culturalBusinessNotes: [
      { claim: "Unapproved claim must not appear", sourceUrl: "https://example.com/about", observedAt: recent, approvedForPersonalization: false },
      { claim: "The business asks partners to use email for proposals", sourceUrl: "https://example.com/contact", observedAt: recent, approvedForPersonalization: true }
    ],
    senderIdentityVerified: true,
    jurisdictionReview: "cleared"
  });
  assert.ok(result.draft.body.startsWith("Dear Formal Publisher team,"));
  assert.ok(result.draft.body.includes("The business asks partners to use email for proposals"));
  assert.equal(result.draft.body.includes("Unapproved claim must not appear"), false);
});

test("legitimate-interest basis remains blocked until jurisdiction review and evidence are recorded", () => {
  const result = runOutreachSpecialists({
    businessName: "Publisher Ltd", email: "hello@example.com", preferredLanguage: "en",
    permissionBasis: "legitimate_interest_review_required", permissionEvidence: "documented balancing assessment",
    suppressionStatus: "clear", industry: "publishing", senderIdentityVerified: true,
    jurisdictionReview: "cleared"
  });
  assert.equal(result.quality.blockers.includes("permission_basis_not_cleared"), false);
  assert.equal(result.quality.maySendAutomatically, false);
});

test("ethical persuasion uses relevance and autonomy, never pressure", () => {
  const agent = ethicalPersuasionAgent({ advertisingGoal: "Find newsletter sponsorships" }, { campaignCategoryFit: "potential_match" });
  assert.equal(agent.relevance, "relevance_signal_present");
  assert.ok(agent.allowedPrinciples.includes("recipient_autonomy"));
  assert.ok(agent.prohibited.includes("false_urgency"));
});
