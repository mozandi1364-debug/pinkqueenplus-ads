import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scorePublisherMatch, validateMatchCriteria, semanticQueryText, semanticTextForListing, cosineSimilarity, combineSemanticMatch } from "../matching.mjs";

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
const compoundSensitive = validateMatchCriteria({ category: "Fashion", audienceKeywords: ["women's fashion", "sexual orientation"] });
assert.equal(compoundSensitive.ok, false);
assert.equal(compoundSensitive.error, "SENSITIVE_TARGETING_NOT_SUPPORTED");
const germanSensitive = validateMatchCriteria({ country: "Germany", audienceKeywords: ["Frauen"] });
assert.equal(germanSensitive.ok, false);
assert.equal(germanSensitive.error, "SENSITIVE_TARGETING_NOT_SUPPORTED");
const persianSensitive = validateMatchCriteria({ category: "Fashion", audienceKeywords: ["زنان"] });
assert.equal(persianSensitive.ok, false);
assert.equal(persianSensitive.error, "SENSITIVE_TARGETING_NOT_SUPPORTED");
const nullInput = validateMatchCriteria(null);
assert.equal(nullInput.ok, false);
assert.equal(validateMatchCriteria({ country: "Germany", minMonthlyReach: -1 }).error, "INVALID_MINIMUM_REACH");
assert.equal(validateMatchCriteria({ country: "Germany", minMonthlyReach: 1000000001 }).error, "INVALID_MINIMUM_REACH");

const onlyCountry = validateMatchCriteria({ country: "Germany" });
assert.equal(onlyCountry.ok, true);
const countryMatch = scorePublisherMatch({ country: "Germany", monthly_reach: 0 }, onlyCountry.criteria);
assert.equal(countryMatch.score, 100);

const worker = readFileSync("worker.js", "utf8");
const routeStart = worker.indexOf('if (path === "/api/matching/preview" && request.method === "POST")');
const routeEnd = worker.indexOf('if (path === "/api/listings" && request.method === "GET")', routeStart);
assert.ok(routeStart >= 0 && routeEnd > routeStart, "Advertiser matching preview route must be registered before public listings.");
const route = worker.slice(routeStart, routeEnd);
assert.ok(route.includes('["advertiser","both"].includes(user.role)'), "Only advertiser and both roles may preview matches.");
assert.ok(route.includes("WHERE status='active'"), "Matching must use active public listings only.");
assert.ok(route.includes("owner_verification_status='verified'"), "Matching must exclude listings without approved owner verification.");
assert.ok(route.includes("availability_status='confirmed'") && route.includes("julianday(availability_expires_at)>julianday('now')"), "Matching must require publisher-confirmed, unexpired availability.");
assert.ok(route.includes("FROM pp_listings"), "Matching must read only the marketplace listing table.");
assert.ok(route.includes("validateMatchCriteria(body)"), "Route must validate advertiser criteria before querying listings.");
assert.ok(!/\b(?:INSERT|UPDATE|DELETE)\b/i.test(route), "Matching preview must remain read-only.");

assert.ok(route.includes("audiences may overlap") && route.includes("not a promise"), "Reach estimate must carry overlap and no-guarantee caveats.");
assert.doesNotMatch(route, /\\b(?:price|pricing|payment|payments|commission|fee|wallet|escrow|withdrawal|budget|eur|usd)\\b/i, "Public matching responses must not expose monetary terminology.");
const semanticRouteStart = worker.indexOf('if (path === "/api/matching/semantic-preview" && request.method === "POST")');
const semanticRouteEnd = worker.indexOf('if (path === "/api/listings" && request.method === "GET")', semanticRouteStart);
assert.ok(semanticRouteStart >= 0 && semanticRouteEnd > semanticRouteStart, "Multilingual semantic matching route must be registered before public listings.");
const semanticRoute = worker.slice(semanticRouteStart, semanticRouteEnd);
assert.ok(semanticRoute.includes('["advertiser","both"].includes(user.role)'), "Semantic previews must be restricted to advertiser roles.");
assert.ok(semanticRoute.includes("WHERE status='active'") && semanticRoute.includes("LIMIT 30"), "Semantic matching must only read a bounded set of active public listings.");
assert.ok(semanticRoute.includes("owner_verification_status='verified'"), "Semantic matching must exclude listings without approved owner verification.");
assert.ok(semanticRoute.includes("availability_status='confirmed'") && semanticRoute.includes("julianday(availability_expires_at)>julianday('now')"), "Semantic matching must require publisher-confirmed, unexpired availability.");
assert.ok(semanticRoute.includes("FROM pp_listings"), "Semantic matching must read only marketplace listing records.");
assert.ok(semanticRoute.includes("semanticVectorsForListings") && semanticRoute.includes("explainable_rules_fallback"), "Semantic matching must retain a deterministic fallback.");
assert.ok(semanticRoute.includes("No sample or fabricated listings"), "Empty inventory must not be filled with fabricated listings.");
assert.doesNotMatch(semanticRoute, /\\b(?:price|pricing|payment|payments|commission|fee|wallet|escrow|withdrawal|budget|eur|usd)\\b/i, "Semantic matching responses must not expose monetary terminology.");
assert.ok(!/INSERT INTO pp_listings|UPDATE pp_listings|DELETE FROM pp_listings/i.test(semanticRoute), "Semantic matching must never create or modify listings.");


const semanticQuery = semanticQueryText({
  category: "Technology",
  country: "Germany",
  language: "German",
  mediaFormat: "Website",
  audienceKeywords: ["AI", "startup founders"]
});
assert.ok(semanticQuery.toLowerCase().includes("technology") && semanticQuery.toLowerCase().includes("germany") && semanticQuery.includes("startup founders"));
const semanticDocument = semanticTextForListing({
  title: "AI tools for women founders",
  description: "Technology software for startups and women.",
  category: "Technology",
  country: "Germany",
  media_format: "Website",
  language: "German",
  audience_description: "Women and men founders"
});
assert.ok(semanticDocument.toLowerCase().includes("technology") && semanticDocument.toLowerCase().includes("germany"));
assert.ok(!/women|men|female|male/i.test(semanticDocument), "Semantic document text must exclude sensitive audience terms.");
assert.equal(cosineSimilarity([1,0,0],[1,0,0]), 1);
assert.equal(cosineSimilarity([1,0],[0,1]), 0);
assert.equal(cosineSimilarity([1,2],[1]), 0);
assert.deepEqual(combineSemanticMatch(80,0.5), { semanticScore: 50, matchScore: 62 });

console.log("EXPLAINABLE AND MULTILINGUAL SEMANTIC PUBLISHER MATCHING: PASS");
