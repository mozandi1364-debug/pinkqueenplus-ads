import test from "node:test";
import assert from "node:assert/strict";
import { analyzeAdvertiserBrief, buildAdvertiserBrief } from "../advertiser-planner.mjs";

test("requires only a campaign goal and a clear offering", () => {
  const result = analyzeAdvertiserBrief({ goal: "traffic", offering: "Promote our new research website" });
  assert.equal(result.ready, true);
  assert.equal(result.completeness, 100);
  assert.equal(result.blockers.length, 0);
});

test("keeps optional geography, language, timing and format unknown when omitted", () => {
  const result = analyzeAdvertiserBrief({ goal: "awareness", offering: "Introduce our new product" });
  for (const key of ["geography", "language", "formats", "timing"]) {
    assert.equal(result.values[key], "");
    assert.equal(result.optional.find(item => item.key === key).status, "optional");
  }
  assert.ok(result.questions.some(question => question.includes("country or region")));
});

test("does not infer or fabricate missing campaign details", () => {
  const result = analyzeAdvertiserBrief({ goal: "leads", offering: "Promote a professional service" });
  const draft = buildAdvertiserBrief({ goal: "leads", offering: "Promote a professional service" });
  assert.ok(result.ready);
  assert.doesNotMatch(draft, /Germany|English|newsletter|budget|EUR|USD/i);
  assert.match(draft, /All preferences above are advertiser-supplied/);
});

test("rejects sensitive personal-attribute targeting", () => {
  const result = analyzeAdvertiserBrief({
    goal: "awareness",
    offering: "Promote a service",
    audienceContext: "Target people by their religion and political affiliation"
  });
  assert.equal(result.ready, false);
  assert.deepEqual(result.sensitiveFields, ["audienceContext"]);
  assert.equal(buildAdvertiserBrief({
    goal: "awareness",
    offering: "Promote a service",
    audienceContext: "Target people by their religion"
  }), "");
});

test("generates measurement suggestions without promising results", () => {
  const traffic = analyzeAdvertiserBrief({ goal: "traffic", offering: "Promote a website" });
  const leads = analyzeAdvertiserBrief({ goal: "leads", offering: "Promote a service" });
  assert.ok(traffic.suggestions.some(value => value.includes("landing-page visits")));
  assert.ok(leads.suggestions.some(value => value.includes("consented enquiries")));
  assert.ok(traffic.suggestions.every(value => !/guarantee|will deliver/i.test(value)));
});

test("normalizes whitespace and bounds every field", () => {
  const result = analyzeAdvertiserBrief({
    goal: "  traffic \n ",
    offering: "x".repeat(900),
    geography: "g".repeat(500)
  });
  assert.equal(result.values.goal, "traffic");
  assert.equal(result.values.offering.length, 320);
  assert.equal(result.values.geography.length, 120);
});

test("draft is plain text and contains no financial or booking fields", () => {
  const draft = buildAdvertiserBrief({
    goal: "launch",
    offering: "Launch an educational app",
    geography: "Global",
    language: "English",
    formats: "Video and newsletters"
  });
  assert.match(draft, /Goal: launch/);
  assert.match(draft, /Geography: Global/);
  assert.doesNotMatch(draft, /price|pricing|budget|currency|payment|booking|reservation/i);
});
