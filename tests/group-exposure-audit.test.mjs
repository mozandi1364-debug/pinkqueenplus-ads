import assert from "node:assert/strict";
import test from "node:test";
import { evaluateGroupExposure } from "../group-exposure-audit.mjs";

const candidates = [
  { id: "de-1", group: "German" }, { id: "de-2", group: "German" },
  { id: "en-1", group: "English" }, { id: "en-2", group: "English" },
  { id: "fr-1", group: "French" }, { id: "fr-2", group: "French" }
];

test("equal eligible pools and equal exposure have representation ratio 1", () => {
  const result = evaluateGroupExposure(candidates, ["de-1", "en-1", "fr-1"], { k: 3 });
  assert.ok(result.groups.every(group => group.representationRatio === 1));
  assert.ok(result.groups.every(group => !group.reviewRecommended));
});

test("low exposure relative to eligible pool is flagged for review, not auto-corrected", () => {
  const result = evaluateGroupExposure(candidates, ["de-1", "de-2", "en-1"], { k: 3, minRepresentationRatio: 0.5 });
  const french = result.groups.find(group => group.group === "French");
  assert.equal(french.representationRatio, 0);
  assert.equal(french.reviewRecommended, true);
});

test("small groups are not flagged by default", () => {
  const result = evaluateGroupExposure([...candidates, { id: "vi-1", group: "Vietnamese" }], ["de-1", "en-1", "fr-1"]);
  assert.equal(result.groups.find(group => group.group === "Vietnamese").reviewRecommended, false);
});

test("rejects duplicate IDs, unknown ranked IDs, and invalid candidates", () => {
  assert.throws(() => evaluateGroupExposure(candidates, ["de-1", "de-1"]), /DUPLICATE_RANKED_ID/);
  assert.throws(() => evaluateGroupExposure(candidates, ["missing"]), /UNKNOWN_RANKED_ID/);
  assert.throws(() => evaluateGroupExposure([{ id: "x", group: "" }], []), /INVALID_CANDIDATE/);
});

test("empty ranking returns zero exposure without division errors", () => {
  const result = evaluateGroupExposure(candidates, []);
  assert.ok(result.groups.every(group => group.exposureShare === 0 && group.representationRatio === 0));
});
