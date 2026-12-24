import assert from "node:assert/strict";
import { scorePublisherMatch, validateMatchCriteria } from "../matching.mjs";

const criteria = validateMatchCriteria({
  category: "Technology",
  country: "Singapore",
  language: "English",
  mediaFormat: "Website",
  audienceKeywords: ["AI", "fintech"],
  minMonthlyReach: 10000
});
assert.equal(criteria.ok, true);

const exact = scorePublisherMatch({
  id: "listing-1",
  title: "AI and fintech tools",
  description: "Technology products for founders",
  category: "Technology",
  country: "Singapore",
  media_format: "Website",
  language: "English",
  audience_description: "AI fintech startup founders",
  monthly_reach: 20000,
  metrics_status: "verified"
}, criteria.criteria);
assert.equal(exact.score, 100);
assert.deepEqual(exact.matchedFactors, ["category","country","language","media_format","contextual_audience","reach_fit"]);
assert.equal(exact.monthlyReach, 20000);
assert.equal(exact.metricsStatus, "verified");

const partial = scorePublisherMatch({
  title: "AI tools",
  description: "For small businesses",
  category: "Technology",
  country: "Singapore",
  media_format: "Website",
  language: "English",
  audience_description: "AI audiences",
  monthly_reach: 5000,
  metrics_status: "self_reported"
}, criteria.criteria);
assert.equal(partial.score, 90);
assert.ok(partial.factors.find(x => x.factor === "contextual_audience").matched === 0.5);
assert.ok(partial.factors.find(x => x.factor === "reach_fit").matched === 0.5);

const noCriteria = validateMatchCriteria({});
assert.equal(noCriteria.ok, false);
assert.equal(noCriteria.error, "MATCH_CRITERIA_REQUIRED");

const sensitive = validateMatchCriteria({ category: "Technology", audienceKeywords: ["religion"] });
assert.equal(sensitive.ok, false);
assert.equal(sensitive.error, "SENSITIVE_TARGETING_NOT_SUPPORTED");

const onlyCountry = validateMatchCriteria({ country: "Germany" });
assert.equal(onlyCountry.ok, true);
const countryMatch = scorePublisherMatch({ country: "Germany", monthly_reach: 0 }, onlyCountry.criteria);
assert.equal(countryMatch.score, 100);

console.log("EXPLAINABLE PUBLISHER MATCHING: PASS");
