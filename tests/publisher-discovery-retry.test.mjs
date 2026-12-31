import test from 'node:test';
import assert from 'node:assert/strict';
import { planDiscoveryRetry } from '../lib/publisher-discovery-retry.mjs';

test('retries transient network and timeout failures with bounded backoff', () => {
  const a = planDiscoveryRetry({ hostKey: 'example.com', failureReason: 'network_error', attemptNumber: 1, now: '2026-12-31T00:00:00Z' });
  const b = planDiscoveryRetry({ hostKey: 'example.com', failureReason: 'timeout', attemptNumber: 2, now: '2026-12-31T00:00:00Z' });
  assert.equal(a.retry, true);
  assert.equal(b.retry, true);
  assert.ok(a.delayMs >= 2000 && a.delayMs <= 3000);
  assert.ok(b.delayMs >= 4000 && b.delayMs <= 5000);
});

test('classifies HTTP 429 and 5xx as transient but ordinary 4xx as permanent', () => {
  assert.equal(planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'http_error', httpStatus: 429 }).retry, true);
  assert.equal(planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'http_error', httpStatus: 503 }).retry, true);
  assert.equal(planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'http_error', httpStatus: 404 }).retry, false);
});

test('never retries robots denial, cross-origin redirects, or oversized responses', () => {
  for (const failureReason of ['robots_denied', 'cross_origin_redirect', 'response_too_large']) {
    assert.equal(planDiscoveryRetry({ hostKey: 'a.test', failureReason }).retry, false);
  }
});

test('stops after the configured retry count', () => {
  assert.equal(planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'network_error', attemptNumber: 3, maxRetries: 2 }).retry, false);
});

test('respects crawl delay and Retry-After while keeping delay bounded', () => {
  const plan = planDiscoveryRetry({
    hostKey: 'a.test', failureReason: 'rate_limited', attemptNumber: 1,
    crawlDelayMs: 5000, retryAfterMs: 15000, now: '2026-12-31T00:00:00Z'
  });
  assert.equal(plan.delayMs, 15000);
  assert.equal(plan.nextAllowedAt, '2026-12-31T00:00:15.000Z');
});

test('rejects invalid retry parameters and unknown failure reasons', () => {
  assert.throws(() => planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'mystery' }), /not recognized/);
  assert.throws(() => planDiscoveryRetry({ hostKey: 'a.test', failureReason: 'timeout', maxRetries: 99 }), /between 0 and 5/);
});
