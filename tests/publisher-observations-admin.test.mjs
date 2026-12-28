import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

const adminKey = "local-test-admin-key";
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function makeEnv({ tableAvailable = true } = {}) {
  const calls = [];
  const observations = [{
    observation_id: "example.com:2026-12-29T12:00:00.000Z:/advertise",
    normalized_host: "example.com",
    page_url: "https://example.com/advertise",
    observed_at: "2026-12-29T12:00:00.000Z",
    http_status: 200,
    robots_status: "fetched",
    page_title: "Advertise",
    page_description: "Advertising information",
    evidence_type: "advertising_language",
    review_status: "needs_human_review"
  }];
  const DB = {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          calls.push({ kind: "first", sql, params });
          if (sql.startsWith("INSERT INTO pp_rate_limits")) return { count: 1 };
          if (sql.includes("FROM pp_admin_config")) return { key_hash: await sha256(adminKey) };
          return null;
        },
        async all() {
          calls.push({ kind: "all", sql, params });
          if (sql.includes("pp_publisher_source_observations")) {
            if (!tableAvailable) throw new Error("no such table");
            if (sql.includes("GROUP BY review_status")) return { results: [{ review_status: "needs_human_review", count: 1 }] };
            return { results: observations };
          }
          return { results: [] };
        },
        async run() { calls.push({ kind: "run", sql, params }); return { meta: { changes: 1 } }; }
      };
      return statement;
    }
  };
  return { env: { DB }, calls };
}

async function request(path, key = adminKey, mock = makeEnv()) {
  const headers = {};
  if (key !== null) headers["X-Admin-Key"] = key;
  const req = new Request("https://api.example.test" + path, { method: "GET", headers });
  const response = await worker.fetch(req, mock.env, {});
  return { response, mock };
}

test("publisher observation endpoint requires the existing admin key guard", async () => {
  const mock = makeEnv();
  const { response } = await request("/api/admin/publisher-observations", "wrong-key", mock);
  assert.equal(response.status, 403);
  assert.equal(mock.calls.some(call => call.sql.includes("pp_publisher_source_observations")), false);
});

test("publisher observation endpoint returns only bounded read-only human-review records", async () => {
  const mock = makeEnv();
  const { response } = await request("/api/admin/publisher-observations?review_status=needs_human_review&limit=10", adminKey, mock);
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.observations.length, 1);
  assert.equal(body.observations[0].review_status, "needs_human_review");
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.match(body.notice, /none is a verified publisher/);
  const dataQuery = mock.calls.find(call => call.sql.includes("pp_publisher_source_observations") && !call.sql.includes("GROUP BY"));
  assert.deepEqual(dataQuery.params, ["needs_human_review", 10]);
  assert.equal(mock.calls.some(call => call.kind === "run" && call.sql.includes("pp_publisher_source_observations")), false);
  assert.equal(mock.calls.some(call => call.kind === "first" && call.sql.startsWith("INSERT INTO pp_rate_limits")), true, "the shared admin guard records rate-limit usage");
  assert.equal(mock.calls.filter(call => call.kind === "run").every(call => call.sql.startsWith("INSERT INTO pp_rate_limits")), true, "the observation route performs no data writes beyond shared rate-limit accounting");
});

test("publisher observation endpoint rejects missing admin credentials before reading observations", async () => {
  const mock = makeEnv();
  const { response } = await request("/api/admin/publisher-observations", null, mock);
  assert.equal(response.status, 403);
  assert.equal(mock.calls.some(call => call.sql.includes("pp_publisher_source_observations")), false);
});

test("publisher observation endpoint rejects invalid filters and unbounded limits", async () => {
  const badFilter = await request("/api/admin/publisher-observations?review_status=approved");
  assert.equal(badFilter.response.status, 400);
  const badLimit = await request("/api/admin/publisher-observations?limit=1000");
  assert.equal(badLimit.response.status, 400);
});

test("publisher observation endpoint reports an unapplied draft migration without leaking DB errors", async () => {
  const mock = makeEnv({ tableAvailable: false });
  const { response } = await request("/api/admin/publisher-observations", adminKey, mock);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: "Publisher observations are not available. The draft D1 migration may not be installed."
  });
});
