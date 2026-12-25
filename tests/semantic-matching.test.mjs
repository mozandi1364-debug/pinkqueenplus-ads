import test from "node:test";
import assert from "node:assert/strict";
import { semanticVectorsForListings } from "../worker.js";

const criteria = { category: "technology", country: "Germany", language: "English", mediaFormat: "website", audienceKeywords: ["AI"] };
const listings = [{ id: "a".repeat(32), title: "AI tools", description: "Technology software", category: "technology", country: "Germany", media_format: "website", language: "English" }];

function fakeDb(changes = 1) {
  return {
    prepare(sql) {
      assert.match(sql, /pp_semantic_match_daily/);
      return { bind(day, neurons) {
        assert.equal(day.length, 10);
        assert.equal(day[4], "-");
        assert.equal(day[7], "-");
        assert.ok(neurons > 0 && neurons < 500);
        return { run: async () => ({ meta: { changes } }) };
      }};
    }
  };
}

test("semantic inference uses one bounded multilingual batch and 256 dimensions", async () => {
  let called = false;
  const env = {
    DB: fakeDb(1),
    AI: { async run(model, payload) {
      called = true;
      assert.equal(model, "@cf/google/embeddinggemma-2");
      assert.equal(payload.dimensions, 256);
      assert.equal(payload.input.length, 2);
      return { data: payload.input.map((_, index) => ({ embedding: Array(256).fill(index + 1) })) };
    }}
  };
  const vectors = await semanticVectorsForListings(env, criteria, listings);
  assert.equal(called, true);
  assert.equal(vectors.length, 2);
  assert.equal(vectors[0].length, 256);
});

test("semantic inference stops when the daily free budget reservation is denied", async () => {
  let called = false;
  const env = { DB: fakeDb(0), AI: { async run() { called = true; return { data: [] }; } } };
  const vectors = await semanticVectorsForListings(env, criteria, listings);
  assert.equal(vectors, null);
  assert.equal(called, false);
});

test("semantic inference gracefully falls back when the model is unavailable", async () => {
  const env = { DB: fakeDb(1), AI: { async run() { throw new Error("model unavailable"); } } };
  const vectors = await semanticVectorsForListings(env, criteria, listings);
  assert.equal(vectors, null);
});
