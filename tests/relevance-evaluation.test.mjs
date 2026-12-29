import assert from "node:assert/strict";
import test from "node:test";
import { evaluateRanking } from "../relevance-evaluation.mjs";

test("computes precision, recall, graded nDCG and reciprocal rank from human judgments", () => {
  const result = evaluateRanking(["a","b","c","d"], { a:3, b:0, c:2, d:1, e:3 }, { k:3 });
  assert.equal(result.precisionAtK, 2/3);
  assert.equal(result.recallAtK, 2/3);
  assert.ok(result.ndcgAtK > 0 && result.ndcgAtK < 1);
  assert.equal(result.reciprocalRankAtK, 1);
  assert.equal(result.relevantInJudgedPool, 3);
});
test("does not silently treat unjudged results as irrelevant", () => {
  assert.throws(() => evaluateRanking(["known","unknown"], { known:2 }, { k:2 }), /UNJUDGED_RETRIEVED_ITEM/);
});
test("empty ranking reports zero metrics without inventing results", () => {
  const result = evaluateRanking([], { a:3, b:2 }, { k:5 });
  assert.equal(result.precisionAtK, 0); assert.equal(result.recallAtK, 0);
  assert.equal(result.ndcgAtK, 0); assert.equal(result.reciprocalRankAtK, 0);
});
test("rejects malformed, duplicate and out-of-range judgments", () => {
  assert.throws(() => evaluateRanking(["a","a"], {a:2}), /DUPLICATE_RANKED_ID/);
  assert.throws(() => evaluateRanking(["a"], {a:4}), /INVALID_RELEVANCE_JUDGMENT/);
  assert.throws(() => evaluateRanking(["a"], {a:2}, {relevanceThreshold:4}), /INVALID_RELEVANCE_THRESHOLD/);
  assert.throws(() => evaluateRanking(["a"], {}), /JUDGMENTS_REQUIRED/);
});
