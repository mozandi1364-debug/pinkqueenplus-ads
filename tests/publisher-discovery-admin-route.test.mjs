import test from "node:test";
import assert from "node:assert/strict";
import { publisherDiscoveryAdminReportResponse } from "../lib/publisher-discovery-admin-route.mjs";

function emptyDb() {
  return {
    prepare(sql) {
      return {
        bind(limit) { this.limit = limit; return this; },
        async first() {
          return {
            tracked_host_attempts:0,fetched:0,human_verified_source_links:0,observed_ad_links:0,
            repeated_host_url_observations:0,robots_blocks:0,http_blocks:0,timeouts:0,
            other_failures:0,review_queue:0,candidates:0,persisted_observations:0
          };
        },
        async all() { return { results:[] }; }
      };
    }
  };
}

test("admin report adapter returns bounded JSON and disables caching", async () => {
  const response = await publisherDiscoveryAdminReportResponse(
    new Request("https://example.test/api/admin/publisher-discovery/report?limit=25"), emptyDb()
  );
  assert.equal(response.status,200);
  assert.equal(response.headers.get("Cache-Control"),"no-store, private");
  const body = await response.json();
  assert.equal(body.counts.persistedObservations,0);
  assert.deepEqual(body.observations,[]);
});

test("admin report adapter rejects invalid limits before database access", async () => {
  let touched=false;
  const response = await publisherDiscoveryAdminReportResponse(
    new Request("https://example.test/api/admin/publisher-discovery/report?limit=201"),
    { prepare(){ touched=true; throw new Error("must not query"); } }
  );
  assert.equal(response.status,400);
  assert.equal(touched,false);
  assert.equal(response.headers.get("Cache-Control"),"no-store, private");
});

test("admin report adapter fails closed when migration is absent", async () => {
  const response = await publisherDiscoveryAdminReportResponse(
    new Request("https://example.test/api/admin/publisher-discovery/report"),
    { prepare(){ throw new Error("no such table"); } }
  );
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:"PUBLISHER_DISCOVERY_STORAGE_NOT_READY"});
  assert.equal(response.headers.get("Cache-Control"),"no-store, private");
});
