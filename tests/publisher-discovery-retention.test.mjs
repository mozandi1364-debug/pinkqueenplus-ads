import test from "node:test";
import assert from "node:assert/strict";
import { planExpiredPublisherDiscoveryObservations, PUBLISHER_DISCOVERY_RETENTION_DAYS } from "../lib/publisher-discovery-retention.mjs";

test("retention planner flags only observations older than 90 days and never deletes", () => {
  const now = Date.parse("2026-12-31T00:00:00.000Z");
  const cutoff = now - PUBLISHER_DISCOVERY_RETENTION_DAYS * 86400000;
  const rows = [
    { observation_id:"old", observed_at:new Date(cutoff - 1).toISOString() },
    { observation_id:"boundary", observed_at:new Date(cutoff).toISOString() },
    { observation_id:"new", observed_at:new Date(cutoff + 1).toISOString() },
    { observation_id:"bad-date", observed_at:"not-a-date" }
  ];
  const snapshot = structuredClone(rows);
  const plan = planExpiredPublisherDiscoveryObservations(rows,{now});
  assert.equal(plan.mode,"dry_run_only");
  assert.equal(plan.expiredCount,1);
  assert.deepEqual(plan.expiredObservationIds,["old"]);
  assert.deepEqual(rows,snapshot);
});

test("retention planner enforces row and retention bounds", () => {
  assert.throws(() => planExpiredPublisherDiscoveryObservations([{observation_id:"x"}],{retentionDays:0}),/retentionDays/);
  assert.throws(() => planExpiredPublisherDiscoveryObservations([], {now:NaN}),/now/);
  assert.throws(() => planExpiredPublisherDiscoveryObservations([{observation_id:"a"},{observation_id:"b"}],{maxRows:1}),/bounded array/);
});
