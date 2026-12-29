import test from "node:test";
import assert from "node:assert/strict";
import { buildStructuredOpportunity, serializeStructuredOpportunity } from "../publisher-opportunity.mjs";

const profile = {
  title: "Independent technology newsletter",
  description: "An independent weekly newsletter covering software, startups and practical technology analysis for readers interested in the digital economy.",
  category: "Technology",
  country: "India",
  contact: "https://example.com/contact",
  mediaFormat: "Newsletter sponsorship",
  language: "English",
  audienceDescription: "Readers interested in software products, startup operations and technology business news.",
  ownershipEvidenceUrl: "https://example.com/about",
  website: "https://example.com",
  monthlyReach: "12000",
  metricsEvidenceUrl: "https://example.com/media-kit"
};

test("creates a structured opportunity using publisher-declared fields only", () => {
  const result = buildStructuredOpportunity(profile);
  assert.equal(result.schema, "pinkqueenplus.opportunity/1.0");
  assert.equal(result.publisher.country, "India");
  assert.deepEqual(result.opportunity.formats, ["Newsletter sponsorship"]);
  assert.equal(result.evidence.monthlyReach.value, 12000);
  assert.equal(result.evidence.monthlyReach.provenance, "publisher_reported");
  assert.equal(result.evidence.monthlyReach.verification, "not_verified");
});

test("does not claim inventory or availability without publisher confirmation", () => {
  const result = buildStructuredOpportunity(profile);
  assert.equal(result.opportunity.availability.status, "not_confirmed");
  assert.equal(result.controls.availabilityChanges, "publisher_confirmation_required");
});

test("requires publisher confirmation and moderation before publication or contact", () => {
  const result = buildStructuredOpportunity(profile);
  assert.equal(result.status, "draft");
  assert.equal(result.controls.publication, "publisher_confirmation_and_moderation_required");
  assert.equal(result.controls.advertiserContact, "not_authorized");
  assert.equal(result.controls.automatedOutreach, false);
  assert.equal(result.controls.automatedPublication, false);
});

test("keeps the free marketplace policy explicit and has no financial terms", () => {
  const result = buildStructuredOpportunity(profile);
  assert.equal(result.marketplacePolicy.freeMarketplace, true);
  assert.equal(result.marketplacePolicy.onlinePayments, false);
  assert.equal(result.marketplacePolicy.commissions, false);
  const serialized = JSON.stringify(result).toLowerCase();
  for (const forbidden of ["price", "currency", "rate", "budget", "fee", "amount", "payment_method"]) {
    assert.equal(serialized.includes(forbidden), false, "unexpected financial field or term: " + forbidden);
  }
});

test("does not invent metrics when the publisher leaves them blank", () => {
  const { monthlyReach, metricsEvidenceUrl, ...withoutMetrics } = profile;
  const result = buildStructuredOpportunity(withoutMetrics);
  assert.equal(result.evidence.monthlyReach.value, null);
  assert.equal(result.evidence.monthlyReach.provenance, "not_provided");
  assert.equal(result.evidence.metricsReview, "not_provided");
});

test("invalid or incomplete profiles cannot become structured opportunities", () => {
  assert.equal(buildStructuredOpportunity({ title: "Incomplete" }), null);
  assert.equal(serializeStructuredOpportunity({ title: "Incomplete" }), "");
});

test("serializes valid opportunities as parseable JSON", () => {
  const serialized = serializeStructuredOpportunity(profile);
  assert.equal(JSON.parse(serialized).schema, "pinkqueenplus.opportunity/1.0");
});
