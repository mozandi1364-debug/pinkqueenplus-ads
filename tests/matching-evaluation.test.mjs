import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  matchesHardConstraints,
  scorePublisherMatch,
  validateMatchCriteria,
  combineSemanticMatch
} from "../matching.mjs";
import { matchingHardConstraintSql } from "../worker.js";

const parsed = validateMatchCriteria({
  category: "Technology",
  country: "Germany",
  language: "German",
  mediaFormat: "Website",
  audienceKeywords: ["AI founders"],
  minMonthlyReach: 5000
});
assert.equal(parsed.ok, true);
const criteria = parsed.criteria;

const fixtures = [
  { id: "de-relevant-1", title: "AI tools for startup founders", description: "Technology research and founder resources", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 20000, similarity: 0.92, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "de-relevant-2", title: "Enterprise software journal", description: "Technology coverage for businesses", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "Business technology readers", monthly_reach: 8000, similarity: 0.78, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "de-offtopic", title: "Regional agriculture bulletin", description: "Farming and crop news", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "Rural agriculture", monthly_reach: 12000, similarity: 0.12, relevant: false, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "wrong-country", title: "AI founders technology newsletter", description: "Highly relevant technology media", category: "Technology", country: "India", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 90000, similarity: 0.99, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "wrong-language", title: "AI founders technology journal", description: "Highly relevant technology media", category: "Technology", country: "Germany", language: "English", media_format: "Website", audience_description: "AI founders", monthly_reach: 90000, similarity: 0.98, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "wrong-format", title: "AI founders technology podcast", description: "Highly relevant technology audio", category: "Technology", country: "Germany", language: "German", media_format: "Podcast", audience_description: "AI founders", monthly_reach: 90000, similarity: 0.97, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "below-reach", title: "AI founders technology blog", description: "Highly relevant technology media", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 4999, similarity: 0.96, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: true },
  { id: "draft-private", title: "Private AI publisher draft", description: "Not approved", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 50000, similarity: 1, relevant: true, status: "draft", owner: "pending", availability: "unconfirmed", unexpired: false },
  { id: "unverified-owner", title: "Unverified AI publisher", description: "Not owner verified", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 50000, similarity: 1, relevant: true, status: "active", owner: "pending", availability: "confirmed", unexpired: true },
  { id: "expired-availability", title: "Expired AI publisher", description: "Availability expired", category: "Technology", country: "Germany", language: "German", media_format: "Website", audience_description: "AI founders", monthly_reach: 50000, similarity: 1, relevant: true, status: "active", owner: "verified", availability: "confirmed", unexpired: false }
];

test("hard country, language, category, format and reach constraints cannot be overridden by semantic similarity", () => {
  const highSimilarityViolations = fixtures.filter(item => item.similarity >= 0.96 && !matchesHardConstraints(item, criteria));
  assert.deepEqual(highSimilarityViolations.map(item => item.id).sort(), ["below-reach", "wrong-country", "wrong-format", "wrong-language"]);
});

test("controlled relevance fixtures produce a transparent top-five precision measure", () => {
  const eligible = fixtures.filter(item =>
    item.status === "active" &&
    item.owner === "verified" &&
    item.availability === "confirmed" &&
    item.unexpired &&
    matchesHardConstraints(item, criteria)
  );
  const ranked = eligible.map(item => {
    const rules = scorePublisherMatch(item, criteria);
    const combined = combineSemanticMatch(rules.score, item.similarity);
    return { id: item.id, score: combined.matchScore, relevant: item.relevant };
  }).sort((a,b) => b.score-a.score);
  const topFive = ranked.slice(0,5);
  const precisionAt5 = topFive.filter(item => item.relevant).length / topFive.length;
  assert.equal(topFive.length, 3);
  assert.equal(precisionAt5, 2/3);
  assert.deepEqual(ranked.map(item => item.id), ["de-relevant-1","de-relevant-2","de-offtopic"]);
});

test("rules-only fallback ranking remains available without semantic scores", () => {
  const ranked = fixtures.filter(item =>
    item.status === "active" && item.owner === "verified" &&
    item.availability === "confirmed" && item.unexpired &&
    matchesHardConstraints(item, criteria)
  ).map(item => ({ id: item.id, score: scorePublisherMatch(item, criteria).score }));
  assert.equal(ranked.length, 3);
  assert.ok(ranked.every(item => Number.isFinite(item.score)));
});

test("bounded SQL applies explicit hard constraints before LIMIT", () => {
  const query = matchingHardConstraintSql(criteria);
  assert.match(query.where, /category/);
  assert.match(query.where, /country/);
  assert.match(query.where, /language/);
  assert.match(query.where, /media_format/);
  assert.match(query.where, /monthly_reach/);
  assert.deepEqual(query.values, ["Technology","Germany","German","Website",5000]);
});

test("both matching endpoints retain public eligibility and advertiser authorization gates", () => {
  const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  for (const endpoint of ["/api/matching/preview", "/api/matching/semantic-preview"]) {
    const start = worker.indexOf('if (path === "' + endpoint + '" && request.method === "POST")');
    const end = worker.indexOf('if (path === "/api/listings" && request.method === "GET")', start);
    assert.ok(start >= 0 && end > start);
    const route = worker.slice(start, end);
    assert.match(route, /\["advertiser","both"\]\.includes\(user\.role\)/);
    assert.match(route, /status='active'/);
    assert.match(route, /owner_verification_status='verified'/);
    assert.match(route, /availability_status='confirmed'/);
    assert.match(route, /matchesHardConstraints\(listing, parsed\.criteria\)/);
    assert.doesNotMatch(route, /SELECT[^;]*owner_id/i);
    assert.doesNotMatch(route, /\b(?:INSERT|UPDATE|DELETE)\b/i);
  }
});

test("unapproved, unverified and expired fixture records never enter the eligible result set", () => {
  const eligible = fixtures.filter(item =>
    item.status === "active" && item.owner === "verified" &&
    item.availability === "confirmed" && item.unexpired &&
    matchesHardConstraints(item, criteria)
  );
  assert.ok(!eligible.some(item => ["draft-private","unverified-owner","expired-availability"].includes(item.id)));
});
