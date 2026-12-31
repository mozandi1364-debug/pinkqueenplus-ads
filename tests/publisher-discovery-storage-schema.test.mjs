import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../migrations/20261231_publisher_discovery_observations.sql', import.meta.url), 'utf8');

test('discovery schema is additive and creates only its two dedicated tables', () => {
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pp_publisher_discovery_observations/);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS pp_publisher_discovery_host_state/);
  assert.doesNotMatch(sql, /DROP TABLE|ALTER TABLE|DELETE FROM|UPDATE\s+pp_/i);
});

test('observations enforce idempotency, bounded evidence, and human verification state', () => {
  assert.match(sql, /idempotency_key TEXT NOT NULL UNIQUE/);
  assert.match(sql, /signal_status IN \('candidate','needs_review','blocked','verified_source'\)/);
  assert.match(sql, /length\(evidence_excerpt\) <= 500/);
  assert.match(sql, /json_valid\(sector_hints_json\)/);
  assert.match(sql, /json_valid\(ad_links_json\)/);
  assert.match(sql, /http_status BETWEEN 100 AND 599/);
});

test('host state enforces durable cooldown fields and bounded counters', () => {
  assert.match(sql, /next_allowed_at TEXT/);
  assert.match(sql, /attempt_count BETWEEN 0 AND 100/);
  assert.match(sql, /failure_count BETWEEN 0 AND 100/);
  assert.match(sql, /idx_pp_publisher_discovery_host_cooldown/);
});

test('indexes support bounded admin reporting and host history', () => {
  assert.match(sql, /idx_pp_publisher_discovery_run/);
  assert.match(sql, /idx_pp_publisher_discovery_status/);
  assert.match(sql, /idx_pp_publisher_discovery_host/);
});
