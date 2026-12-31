import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareDiscoveryObservation, persistDiscoveryObservation } from '../lib/publisher-discovery-storage.mjs';

const valid = {
  observationId: 'obs-1',
  runId: 'run-1',
  sourceUrl: 'https://www.example.com/advertise/?utm_source=test#top',
  canonicalUrl: 'https://example.com/advertise/',
  observedAt: '2026-12-31T03:00:00.000Z',
  httpStatus: 200,
  pageTitle: 'Advertise with Example',
  siteName: 'Example',
  description: 'Public advertising information',
  sectorHints: ['media', 'technology'],
  adLinks: ['https://www.example.com/media-kit'],
  evidenceExcerpt: 'Advertise with Example',
  signalStatus: 'needs_review'
};

test('normalizes host and URL and creates stable idempotency key', () => {
  const row = prepareDiscoveryObservation(valid);
  assert.equal(row.hostKey, 'example.com');
  assert.equal(row.sourceUrl, 'https://www.example.com/advertise');
  assert.equal(row.canonicalUrl, 'https://example.com/advertise');
  assert.equal(row.idempotencyKey, JSON.stringify(['example.com', 'https://www.example.com/advertise', 'run-1']));
});

test('rejects unsafe URLs, cross-origin canonical/ad links and unreviewed verification', () => {
  assert.throws(() => prepareDiscoveryObservation({ ...valid, sourceUrl: 'http://example.com' }), /HTTPS/);
  assert.throws(() => prepareDiscoveryObservation({ ...valid, canonicalUrl: 'https://other.test/page' }), /same normalized host/);
  assert.throws(() => prepareDiscoveryObservation({ ...valid, adLinks: ['https://other.test/ad'] }), /same-origin/);
  assert.throws(() => prepareDiscoveryObservation({ ...valid, signalStatus: 'verified_source' }), /candidate, needs_review, or blocked/);
});

test('rejects oversized evidence, invalid status and personal-data-shaped extra fields are not persisted', () => {
  assert.throws(() => prepareDiscoveryObservation({ ...valid, evidenceExcerpt: 'x'.repeat(501) }), /500 characters/);
  assert.throws(() => prepareDiscoveryObservation({ ...valid, httpStatus: 700 }), /between 100 and 599/);
  const row = prepareDiscoveryObservation({ ...valid, email: 'private@example.com', phone: '+1 555 0100' });
  assert.equal(Object.hasOwn(row, 'email'), false);
  assert.equal(Object.hasOwn(row, 'phone'), false);
});

test('writes observation and host cooldown atomically through a bounded D1 batch', async () => {
  const calls = [];
  const db = {
    prepare(sql) {
      return { bind(...args) { calls.push({ sql, args }); return { sql, args }; } };
    },
    async batch(statements) {
      assert.equal(statements.length, 2);
      return [{ meta: { changes: 1 } }, { meta: { changes: 1 } }];
    }
  };
  const result = await persistDiscoveryObservation(db, { ...valid, nextAllowedAt: '2026-12-31T03:00:02.000Z' });
  assert.equal(result.inserted, true);
  assert.equal(result.hostStateUpdated, true);
  assert.match(calls[0].sql, /ON CONFLICT\(idempotency_key\) DO NOTHING/);
  assert.match(calls[1].sql, /next_allowed_at = excluded.next_allowed_at/);
  assert.equal(calls[0].args.length, 16);
});

test('duplicate observation reports no insert while preserving host state update', async () => {
  const db = {
    prepare(sql) { return { bind() { return { sql }; } }; },
    async batch() { return [{ meta: { changes: 0 } }, { meta: { changes: 1 } }]; }
  };
  const result = await persistDiscoveryObservation(db, valid);
  assert.equal(result.inserted, false);
  assert.equal(result.hostStateUpdated, true);
});

test('rejects databases without atomic batch support', async () => {
  await assert.rejects(() => persistDiscoveryObservation({ prepare() {} }, valid), /batch/);
});

test('accepts normalized retry outcomes and validates persisted cooldown timestamps', () => {
  for (const failureReason of ['http_4xx', 'http_5xx', 'rate_limited']) {
    assert.equal(prepareDiscoveryObservation({ ...valid, failureReason }).failureReason, failureReason);
  }
  assert.throws(() => prepareDiscoveryObservation({
    ...valid, nextAllowedAt: '2026-12-30T00:00:00Z'
  }), /no earlier than observedAt/);
  assert.equal(prepareDiscoveryObservation({
    ...valid, nextAllowedAt: '2026-12-31T03:00:02Z'
  }).nextAllowedAt, '2026-12-31T03:00:02.000Z');
});
