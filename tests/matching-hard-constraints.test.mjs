import assert from "node:assert/strict";
import test from "node:test";
import { matchesHardConstraints } from "../matching.mjs";
import { matchingHardConstraintSql } from "../worker.js";

const listing = { category: "Technology", country: "Singapore", language: "English", media_format: "Newsletter", monthly_reach: 25000 };

test("all explicit campaign selections are enforced as hard constraints", () => {
  const criteria = { category: "technology", country: " SINGAPORE ", language: "english", mediaFormat: "newsletter", minMonthlyReach: 20000 };
  assert.equal(matchesHardConstraints(listing, criteria), true);
  for (const [key, value] of Object.entries({ category: "Fashion", country: "Germany", language: "German", mediaFormat: "Website", minMonthlyReach: 30000 })) {
    assert.equal(matchesHardConstraints(listing, { ...criteria, [key]: value }), false, key);
  }
});

test("missing or malformed listing reach fails a selected minimum reach floor", () => {
  assert.equal(matchesHardConstraints({ ...listing, monthly_reach: null }, { minMonthlyReach: 1 }), false);
  assert.equal(matchesHardConstraints({ ...listing, monthly_reach: "unknown" }, { minMonthlyReach: 1 }), false);
  assert.equal(matchesHardConstraints(listing, { minMonthlyReach: 0 }), true);
});

test("SQL hard filters use bound values and never interpolate advertiser input", () => {
  const criteria = { category: "Tech' OR 1=1 --", country: "Germany", language: "English", mediaFormat: "Website", minMonthlyReach: 10000 };
  const result = matchingHardConstraintSql(criteria);
  assert.match(result.where, /LOWER\(TRIM\(category\)\)=LOWER\(TRIM\(\?\)\)/);
  assert.match(result.where, /LOWER\(TRIM\(country\)\)=LOWER\(TRIM\(\?\)\)/);
  assert.match(result.where, /LOWER\(TRIM\(language\)\)=LOWER\(TRIM\(\?\)\)/);
  assert.match(result.where, /LOWER\(TRIM\(media_format\)\)=LOWER\(TRIM\(\?\)\)/);
  assert.match(result.where, /COALESCE\(monthly_reach,0\)>=\?/);
  assert.deepEqual(result.values, ["Tech' OR 1=1 --", "Germany", "English", "Website", 10000]);
  assert.equal(result.where.includes(criteria.category), false);
});

test("both matching routes apply hard filters before ranking or semantic inference", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const ordinaryStart = source.indexOf('if (path === "/api/matching/preview" && request.method === "POST")');
  const semanticStart = source.indexOf('if (path === "/api/matching/semantic-preview" && request.method === "POST")');
  const listingsStart = source.indexOf('if (path === "/api/listings" && request.method === "GET")');
  assert.ok(ordinaryStart >= 0 && semanticStart > ordinaryStart && listingsStart > semanticStart);
  const ordinary = source.slice(ordinaryStart, semanticStart);
  const semantic = source.slice(semanticStart, listingsStart);
  assert.match(ordinary, /matchingHardConstraintSql\(parsed\.criteria\)/);
  assert.match(ordinary, /matchesHardConstraints\(listing, parsed\.criteria\)/);
  assert.match(semantic, /matchingHardConstraintSql\(parsed\.criteria\)/);
  assert.match(semantic, /filter\(listing => matchesHardConstraints\(listing, parsed\.criteria\)\)/);
  assert.ok(semantic.indexOf("matchesHardConstraints") < semantic.indexOf("semanticVectorsForListings"));
});
