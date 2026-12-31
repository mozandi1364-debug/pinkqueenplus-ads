import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../worker.js";

const ADMIN_KEY = "test-admin-key-for-publisher-discovery";
const ADMIN_HASH = createHash("sha256").update(ADMIN_KEY).digest("hex");

function makeAdminEnv() {
  const queries = [];
  const writes = [];
  const DB = {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          queries.push({ kind: "first", sql, params });
          if (sql.startsWith("INSERT INTO pp_rate_limits")) return { count: 1 };
          if (sql.includes("FROM pp_admin_config")) return { key_hash: ADMIN_HASH };
          if (sql.includes("WITH observations AS")) return {
            persisted_observations: 0, fetched: null, robots_blocks: null,
            http_blocks: null, timeouts: null, other_failures: null,
            review_queue: null, candidates: null, human_verified_source_links: null,
            observed_ad_links: null, repeated_host_url_observations: 0,
            tracked_host_attempts: 0
          };
          return null;
        },
        async all() {
          queries.push({ kind: "all", sql, params });
          return { results: [] };
        },
        async run() {
          writes.push({ sql, params });
          return { success: true, meta: { changes: 1 } };
        }
      };
      return statement;
    },
    batch(statements) { return Promise.all(statements.map(x => x.run())); }
  };
  return { env: { DB }, queries, writes };
}

async function callReport(key) {
  const mock = makeAdminEnv();
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/publisher-discovery/report?limit=25", {
    method: "GET",
    headers: key ? { "X-Admin-Key": key } : {}
  });
  const response = await worker.fetch(request, mock.env, {});
  return { response, mock };
}

test("publisher discovery report rejects requests without the admin key before reading report tables", async () => {
  const { response, mock } = await callReport("");
  assert.equal(response.status, 403);
  assert.equal(mock.queries.some(x => x.sql.includes("WITH observations AS")), false);
});

test("publisher discovery report is available only after the existing server-side admin key guard", async () => {
  const { response, mock } = await callReport(ADMIN_KEY);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Cache-Control"), "no-store, private");
  const body = await response.json();
  assert.equal(body.counts.persistedObservations, 0);
  assert.equal(body.counts.trackedHostAttempts, 0);
  assert.deepEqual(body.observations, []);
  assert.equal(mock.queries.some(x => x.sql.includes("WITH observations AS")), true);
});

test("publisher discovery report returns a bounded validation error for invalid limits", async () => {
  const mock = makeAdminEnv();
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/publisher-discovery/report?limit=999", {
    method: "GET",
    headers: { "X-Admin-Key": ADMIN_KEY }
  });
  const response = await worker.fetch(request, mock.env, {});
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: "INVALID_REPORT_LIMIT", maximum: 200 });
  assert.equal(mock.queries.some(x => x.sql.includes("WITH observations AS")), false);
});
