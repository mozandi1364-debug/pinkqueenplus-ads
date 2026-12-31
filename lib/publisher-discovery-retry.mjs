const TRANSIENT_REASONS = new Set(['network_error', 'timeout', 'http_5xx', 'rate_limited']);
const PERMANENT_REASONS = new Set([
  'robots_denied', 'cross_origin_redirect', 'redirect_loop', 'unsupported_content_type',
  'response_too_large', 'soft_404', 'invalid_url', 'parse_error', 'http_4xx'
]);

function boundedInteger(value, fallback, min, max, name) {
  const number = value ?? fallback;
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new TypeError(name + ' must be an integer between ' + min + ' and ' + max);
  }
  return number;
}

function stableJitter(hostKey, attempt, spread) {
  let hash = 2166136261;
  for (const char of String(hostKey) + ':' + attempt) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % (spread + 1);
}

/**
 * Pure retry planner. It never sleeps, fetches, or schedules work.
 * Caller must enforce the returned nextAllowedAt and global crawl budget.
 */
export function planDiscoveryRetry({
  hostKey,
  failureReason,
  httpStatus = null,
  attemptNumber = 1,
  now = Date.now(),
  crawlDelayMs = 1000,
  retryAfterMs = 0,
  maxRetries = 2,
  baseDelayMs = 2000,
  maxDelayMs = 60000
}) {
  if (typeof hostKey !== 'string' || !hostKey.trim() || hostKey.length > 253) {
    throw new TypeError('hostKey is required and must be at most 253 characters');
  }
  const attempt = boundedInteger(attemptNumber, 1, 1, 100, 'attemptNumber');
  const retries = boundedInteger(maxRetries, 2, 0, 5, 'maxRetries');
  const crawl = boundedInteger(crawlDelayMs, 1000, 0, 120000, 'crawlDelayMs');
  const retryAfter = boundedInteger(retryAfterMs, 0, 0, 120000, 'retryAfterMs');
  const base = boundedInteger(baseDelayMs, 2000, 250, 30000, 'baseDelayMs');
  const cap = boundedInteger(maxDelayMs, 60000, base, 120000, 'maxDelayMs');
  const timestamp = typeof now === 'string' ? Date.parse(now) : now;
  if (!Number.isFinite(timestamp)) throw new TypeError('now must be a valid timestamp');

  let reason = failureReason;
  if (reason === 'http_error') {
    if (!Number.isInteger(httpStatus) || httpStatus < 400 || httpStatus > 599) {
      throw new TypeError('http_error requires an HTTP status from 400 to 599');
    }
    reason = httpStatus === 429 ? 'rate_limited' : httpStatus >= 500 ? 'http_5xx' : 'http_4xx';
  }
  if (!TRANSIENT_REASONS.has(reason) && !PERMANENT_REASONS.has(reason)) {
    throw new TypeError('failureReason is not recognized');
  }

  const retry = TRANSIENT_REASONS.has(reason) && attempt <= retries;
  if (!retry) {
    return {
      retry: false,
      reason,
      nextAllowedAt: new Date(timestamp + Math.max(crawl, 60000)).toISOString(),
      delayMs: Math.max(crawl, 60000)
    };
  }

  const exponential = Math.min(cap, base * (2 ** (attempt - 1)));
  const jitter = stableJitter(hostKey.trim().toLowerCase(), attempt, Math.min(1000, Math.floor(exponential / 4)));
  const delayMs = Math.min(120000, Math.max(crawl, retryAfter, exponential + jitter));
  return {
    retry: true,
    reason,
    nextAllowedAt: new Date(timestamp + delayMs).toISOString(),
    delayMs
  };
}
