import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { persistDiscoveryObservation } from '../lib/publisher-discovery-storage.mjs';
import { planDiscoveryRetry } from '../lib/publisher-discovery-retry.mjs';

const migration = await readFile(new URL('../migrations/20261231_publisher_discovery_observations.sql', import.meta.url), 'utf8');

function createD1LikeAdapter(sqlite) {
  return {
    prepare(sql) {
      return { sql, bind(...args) { return { sql, args }; } };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(({ sql, args }) => {
          const result = sqlite.prepare(sql).run(...args);
          return { meta: { changes: Number(result.changes) } };
        });
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    }
  };
}

test('retry planner cooldown is persisted consistently in SQLite host state', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(migration);
    const db = createD1LikeAdapter(sqlite);
    const now = '2026-12-31T04:00:00.000Z';
    const retry = planDiscoveryRetry({
      hostKey: 'publisher.example',
      failureReason: 'network_error',
      attemptNumber: 1,
      now,
      crawlDelayMs: 5000,
      baseDelayMs: 2000
    });
    assert.equal(retry.retry, true);
    assert.ok(Date.parse(retry.nextAllowedAt) > Date.parse(now));

    const result = await persistDiscoveryObservation(db, {
      observationId: 'retry-integration-1',
      runId: 'retry-integration-run',
      sourceUrl: 'https://publisher.example/advertise',
      observedAt: now,
      nextAllowedAt: retry.nextAllowedAt,
      failureReason: 'network_error',
      signalStatus: 'blocked',
      httpStatus: null
    });
    assert.equal(result.inserted, true);

    const host = sqlite.prepare(
      'SELECT attempt_count, failure_count, next_allowed_at, last_failure_reason FROM pp_publisher_discovery_host_state WHERE host_key = ?'
    ).get('publisher.example');
    assert.equal(Number(host.attempt_count), 1);
    assert.equal(Number(host.failure_count), 1);
    assert.equal(host.next_allowed_at, retry.nextAllowedAt);
    assert.equal(host.last_failure_reason, 'network_error');
  } finally {
    sqlite.close();
  }
});
