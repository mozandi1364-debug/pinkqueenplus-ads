import test from "node:test";
import assert from "node:assert/strict";
import worker, { pruneInactiveVectorizeListings, semanticVectorsForListings, vectorizeSemanticScores } from "../worker.js";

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


test("inactive publisher vectors are deleted and their tracking rows removed", async () => {
  const deleted = [];
  const removed = [];
  const env = {
    VECTORIZE: { async deleteByIds(ids) { deleted.push(...ids); return { mutationId: "delete-1" }; } },
    DB: {
      prepare(sql) {
        if (sql.startsWith("SELECT i.listing_id")) {
          return { async all() { return { results: [
            { listing_id: "inactive", vector_id: "listing-inactive" }
          ] }; } };
        }
        return { bind(...values) { return { sql, values }; } };
      },
      async batch(statements) { removed.push(...statements); return []; }
    }
  };
  const ok = await pruneInactiveVectorizeListings(env);
  assert.equal(ok, true);
  assert.deepEqual(deleted, ["listing-inactive"]);
  assert.equal(removed.length, 1);
  assert.deepEqual(removed[0].values, ["inactive", "listing-inactive"]);
});

test("inactive-vector cleanup leaves tracking intact when Vectorize deletion fails", async () => {
  let batchCalls = 0;
  const env = {
    VECTORIZE: { async deleteByIds() { throw new Error("temporary delete failure"); } },
    DB: {
      prepare(sql) {
        if (sql.startsWith("SELECT i.listing_id")) return { async all() { return { results: [{ listing_id: "inactive", vector_id: "listing-inactive" }] }; } };
        return { bind() { return {}; } };
      },
      async batch() { batchCalls += 1; }
    }
  };
  const ok = await pruneInactiveVectorizeListings(env);
  assert.equal(ok, false);
  assert.equal(batchCalls, 0);
});

test("Vectorize stores approved listing embeddings and returns indexed similarity scores", async () => {
  let upserted = [];
  let queried = false;
  const env = {
    VECTORIZE: {
      async getByIds() { return []; },
      async upsert(records) { upserted = records; return { mutationId: "mutation-1" }; },
      async query(vector, options) {
        queried = true;
        assert.equal(vector.length, 256);
        assert.equal(options.topK, 1);
        assert.equal(options.namespace, "approved-listings");
        assert.equal(options.returnMetadata, "all");
        return { matches: [{ id: "listing-" + listings[0].id, score: 0.91 }] };
      }
    }
  };
  const vectors = [Array(256).fill(0.1), Array(256).fill(0.2)];
  const scores = await vectorizeSemanticScores(env, listings, vectors);
  assert.equal(upserted.length, 1);
  assert.equal(upserted[0].id, "listing-" + listings[0].id);
  assert.equal(upserted[0].metadata.listingId, listings[0].id);
  assert.equal(upserted[0].namespace, "approved-listings");
  assert.equal(queried, true);
  assert.equal(scores.get(listings[0].id), 0.91);
});


test("Vectorize skips unchanged listing embeddings and D1 tracking writes", async () => {
  let upsertCalls = 0;
  let d1BatchCalls = 0;
  const env = {
    DB: {
      prepare() { return { bind() { return { async all() { return { results: [{ listing_id: listings[0].id, vector_id: "listing-" + listings[0].id, updated_at: "2026-12-27 08:00:00" }] }; } }; } }; },
      async batch() { d1BatchCalls += 1; }
    },
    VECTORIZE: {
      async getByIds(ids) {
        return [{ id: ids[0], metadata: { listingId: listings[0].id, updatedAt: "2026-12-27 08:00:00" } }];
      },
      async upsert() { upsertCalls += 1; },
      async query() { return { matches: [{ id: "listing-" + listings[0].id, score: 0.88 }] }; }
    }
  };
  const unchanged = [{ ...listings[0], updated_at: "2026-12-27 08:00:00" }];
  await vectorizeSemanticScores(env, unchanged, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upsertCalls, 0);
  assert.equal(d1BatchCalls, 0);
});

test("Vectorize refreshes an embedding when its listing timestamp changes", async () => {
  let upserted = [];
  const env = {
    VECTORIZE: {
      async getByIds(ids) {
        return [{ id: ids[0], metadata: { listingId: listings[0].id, updatedAt: "2026-12-26 08:00:00" } }];
      },
      async upsert(records) { upserted = records; },
      async query() { return { matches: [{ id: "listing-" + listings[0].id, score: 0.88 }] }; }
    }
  };
  const changed = [{ ...listings[0], updated_at: "2026-12-27 08:00:00" }];
  await vectorizeSemanticScores(env, changed, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upserted.length, 1);
  assert.equal(upserted[0].metadata.updatedAt, "2026-12-27 08:00:00");
});



test("Vectorize repairs a missing D1 tracking row without rewriting an unchanged vector", async () => {
  let upsertCalls = 0;
  let batchCalls = 0;
  const env = {
    DB: {
      prepare(sql) {
        return {
          bind() {
            return { async all() { return { results: [] }; } };
          }
        };
      },
      async batch(statements) { batchCalls += 1; assert.equal(statements.length, 1); }
    },
    VECTORIZE: {
      async getByIds(ids) { return [{ id: ids[0], metadata: { listingId: listings[0].id, updatedAt: "2026-12-27 08:00:00" } }]; },
      async upsert() { upsertCalls += 1; },
      async query() { return { matches: [{ id: "listing-" + listings[0].id, score: 0.88 }] }; }
    }
  };
  const unchanged = [{ ...listings[0], updated_at: "2026-12-27 08:00:00" }];
  await vectorizeSemanticScores(env, unchanged, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upsertCalls, 0);
  assert.equal(batchCalls, 1);
});

test("Vectorize avoids quota-consuming writes when the existing-vector lookup fails", async () => {
  let upsertCalls = 0;
  const env = {
    VECTORIZE: {
      async getByIds() { throw new Error("temporary read failure"); },
      async upsert() { upsertCalls += 1; },
      async query() { return { matches: [{ id: "listing-" + listings[0].id, score: 0.84 }] }; }
    }
  };
  const scores = await vectorizeSemanticScores(env, listings, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upsertCalls, 0);
  assert.equal(scores, null);
});

test("Vectorize avoids writes when read-before-write is unsupported", async () => {
  let upsertCalls = 0;
  const env = { VECTORIZE: { async upsert() { upsertCalls += 1; }, async query() { return { matches: [] }; } } };
  const scores = await vectorizeSemanticScores(env, listings, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upsertCalls, 0);
  assert.equal(scores, null);
});

test("Vectorize returns null when the index has no visible matches yet", async () => {
  const env = {
    VECTORIZE: {
      async getByIds() { return []; },
      async upsert() { return { mutationId: "pending" }; },
      async query() { return { matches: [] }; }
    }
  };
  const scores = await vectorizeSemanticScores(env, listings, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(scores, null);
});

test("Vectorize does not write before the D1 lifecycle migration is available", async () => {
  let upsertCalls = 0;
  const env = {
    DB: { prepare() { return { bind() { return { async all() { throw new Error("no such table: pp_semantic_vector_index"); } }; } }; }, async batch() { throw new Error("unexpected D1 write"); } },
    VECTORIZE: {
      async getByIds() { return []; },
      async upsert() { upsertCalls += 1; },
      async query() { return { matches: [] }; }
    }
  };
  const scores = await vectorizeSemanticScores(env, listings, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(upsertCalls, 0);
  assert.equal(scores, null);
});

test("Vectorize safely falls back when the binding is unavailable", async () => {
  const scores = await vectorizeSemanticScores({}, listings, [Array(256).fill(0), Array(256).fill(1)]);
  assert.equal(scores, null);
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

test("semantic preview rejects anonymous POST requests", async () => {
  const request = new Request("https://api.test/api/matching/semantic-preview", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ category: "technology" })
  });
  const response = await worker.fetch(request, {}, {});
  assert.equal(response.status, 401);
});

test("semantic preview rejects publisher-only roles", async () => {
  const db = {
    prepare(sql) {
      assert.match(sql, /SELECT u\.id,u\.email,u\.display_name,u\.role/);
      return { bind() { return { first: async () => ({ id: "publisher-1", role: "publisher" }) }; } };
    }
  };
  const request = new Request("https://api.test/api/matching/semantic-preview", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer valid-test-session" },
    body: JSON.stringify({ category: "technology" })
  });
  const response = await worker.fetch(request, { DB: db }, {});
  assert.equal(response.status, 403);
});

test("advertiser with empty inventory gets a truthful no-inventory result", async () => {
  const db = {
    prepare(sql) {
      if (sql.includes("SELECT u.id,u.email,u.display_name,u.role")) {
        return { bind() { return { first: async () => ({ id: "advertiser-1", role: "advertiser" }) }; } };
      }
      if (sql.includes("INSERT INTO pp_rate_limits")) {
        return { bind() { return { first: async () => ({ count: 1 }) }; } };
      }
      if (sql.includes("FROM pp_listings WHERE status='active'")) {
        return {
          bind(...values) {
            assert.deepEqual(values, ["technology", "Germany"]);
            return { all: async () => ({ results: [] }) };
          },
          all: async () => ({ results: [] })
        };
      }
      throw new Error("Unexpected SQL in semantic preview test: " + sql);
    }
  };
  const request = new Request("https://api.test/api/matching/semantic-preview", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer valid-test-session", "CF-Connecting-IP": "192.0.2.1" },
    body: JSON.stringify({ category: "technology", country: "Germany" })
  });
  const response = await worker.fetch(request, { DB: db, AI: { run: async () => { throw new Error("AI must not run for empty inventory"); } } }, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.matchingMode, "no_inventory");
  assert.deepEqual(body.matches, []);
  assert.match(body.notice, /No sample or fabricated listings/);
});
