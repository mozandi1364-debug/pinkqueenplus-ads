import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { persistDiscoveryObservation } from '../lib/publisher-discovery-storage.mjs';

const migration = await readFile(new URL('../migrations/20261231_publisher_discovery_observations.sql', import.meta.url), 'utf8');
const valid = {
  observationId: 'sqlite-obs-1',
  runId: 'sqlite-run-1',
  sourceUrl: 'https://publisher.example/advertise',
  observedAt: '2026-12-31T03:00:00.000Z',
  nextAllowedAt: '2026-12-31T03:00:15.000Z',
  httpStatus: 200,
  pageTitle: 'Advertise',
  siteName: 'Publisher Example',
  description: 'Public ad information',
  sectorHints: ['media'],
  adLinks: ['https://publisher.example/media-kit'],
  evidenceExcerpt: 'Advertise with us',
  signalStatus: 'needs_review'
};

function createD1LikeAdapter(sqlite) {
  return {
    prepare(sql) {
      return {
        bind(...args) { return { sql, args }; }
      };
    },
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(statement => {
          const result = sqlite.prepare(statement.sql).run(...statement.args);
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

test('real SQLite migration persists observation and host cooldown atomically and idempotently', async () => {
  const sqlite = new DatabaseSync(':memory:');
  try {
    sqlite.exec(migration);
    const db = createD1LikeAdapter(sqlite);

    const first = await persistDiscoveryObservation(db, valid);
    assert.equal(first.inserted, true);
    assert.equal(first.hostStateUpdated, true);

    const duplicate = await persistDiscoveryObservation(db, valid);
    assert.equal(duplicate.inserted, false);
    assert.equal(duplicate.hostStateUpdated, true);

    const observations = sqlite.prepare('SELECT COUNT(*) AS count FROM pp_publisher_discovery_observations').get();
    assert.equal(Number(observations.count), 1);

    const host = sqlite.prepare('SELECT attempt_count, failure_count, next_allowed_at FROM pp_publisher_discovery_host_state WHERE host_key = ?').get('publisher.example');
    assert.equal(Number(host.attempt_count), 2);
    assert.equal(Number(host.failure_count), 0);
    assert.equal(host.next_allowed_at, valid.nextAllowedAt);

    await assert.rejects(() => persistDiscoveryObservation(db, {
      ...valid, observationId: 'sqlite-obs-bad', runId: 'sqlite-run-bad',
      nextAllowedAt: '2026-12-30T00:00:00.000Z'
    }), /no earlier than observedAt/);
    const afterInvalid = sqlite.prepare('SELECT COUNT(*) AS count FROM pp_publisher_discovery_observations').get();
    assert.equal(Number(afterInvalid.count), 1);
  } finally {
    sqlite.close();
  }
});
