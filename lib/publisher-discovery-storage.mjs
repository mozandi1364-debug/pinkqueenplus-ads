const STATUSES = new Set(['candidate', 'needs_review', 'blocked']);
const FAILURE_REASONS = new Set([
  'robots_denied', 'cross_origin_redirect', 'redirect_loop', 'timeout',
  'network_error', 'http_error', 'http_4xx', 'http_5xx', 'rate_limited',
  'unsupported_content_type', 'response_too_large',
  'soft_404', 'invalid_url', 'parse_error'
]);

function boundedText(value, max, field) {
  if (value == null) return null;
  if (typeof value !== 'string' || value.length > max) {
    throw new TypeError(field + ' must be a string of at most ' + max + ' characters');
  }
  return value.trim() || null;
}

function normalizedHttpsUrl(value, field) {
  let url;
  try { url = new URL(value); } catch { throw new TypeError(field + ' must be a valid URL'); }
  if (url.protocol !== 'https:' || url.username || url.password) {
    throw new TypeError(field + ' must be an HTTPS URL without credentials');
  }
  url.hash = '';
  url.search = '';
  if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
  return url;
}

function normalizedArray(value, maxItems, maxLength, field) {
  if (value == null) return [];
  if (!Array.isArray(value) || value.length > maxItems ||
      value.some(item => typeof item !== 'string' || !item.trim() || item.length > maxLength)) {
    throw new TypeError(field + ' must be a bounded array of strings');
  }
  return [...new Set(value.map(item => item.trim()))];
}

export function prepareDiscoveryObservation(input) {
  if (!input || typeof input !== 'object') throw new TypeError('observation is required');
  const source = normalizedHttpsUrl(input.sourceUrl, 'sourceUrl');
  const hostKey = source.hostname.toLowerCase().replace(/^www\./, '');
  if (hostKey.length > 253) throw new TypeError('hostKey is too long');

  const canonical = input.canonicalUrl ? normalizedHttpsUrl(input.canonicalUrl, 'canonicalUrl') : null;
  if (canonical && canonical.hostname.toLowerCase().replace(/^www\./, '') !== hostKey) {
    throw new TypeError('canonicalUrl must remain on the same normalized host');
  }

  const status = input.signalStatus ?? 'candidate';
  if (!STATUSES.has(status)) throw new TypeError('signalStatus must be candidate, needs_review, or blocked');
  const failureReason = input.failureReason ?? null;
  if (failureReason !== null && !FAILURE_REASONS.has(failureReason)) {
    throw new TypeError('failureReason is not an allowed value');
  }
  const observedAt = input.observedAt;
  if (typeof observedAt !== 'string' || !Number.isFinite(Date.parse(observedAt))) {
    throw new TypeError('observedAt must be a valid timestamp');
  }
  const nextAllowedAt = input.nextAllowedAt ?? null;
  if (nextAllowedAt !== null &&
      (typeof nextAllowedAt !== 'string' || !Number.isFinite(Date.parse(nextAllowedAt)) ||
       Date.parse(nextAllowedAt) < Date.parse(observedAt))) {
    throw new TypeError('nextAllowedAt must be a valid timestamp no earlier than observedAt');
  }
  if (!input.runId || typeof input.runId !== 'string' || input.runId.length > 100) {
    throw new TypeError('runId is required and must be at most 100 characters');
  }
  if (!input.observationId || typeof input.observationId !== 'string' || input.observationId.length > 100) {
    throw new TypeError('observationId is required and must be at most 100 characters');
  }
  if (input.httpStatus != null &&
      (!Number.isInteger(input.httpStatus) || input.httpStatus < 100 || input.httpStatus > 599)) {
    throw new TypeError('httpStatus must be an integer between 100 and 599');
  }

  const adLinks = normalizedArray(input.adLinks, 20, 2048, 'adLinks').map(value => {
    const url = normalizedHttpsUrl(value, 'adLinks item');
    if (url.origin !== source.origin) throw new TypeError('adLinks must be same-origin');
    return url.toString();
  });
  const sectorHints = normalizedArray(input.sectorHints, 20, 60, 'sectorHints');

  return {
    observationId: input.observationId,
    idempotencyKey: JSON.stringify([hostKey, source.toString(), input.runId]),
    hostKey,
    sourceUrl: source.toString(),
    canonicalUrl: canonical?.toString() ?? null,
    observedAt: new Date(observedAt).toISOString(),
    httpStatus: input.httpStatus ?? null,
    pageTitle: boundedText(input.pageTitle, 300, 'pageTitle'),
    siteName: boundedText(input.siteName, 200, 'siteName'),
    description: boundedText(input.description, 500, 'description'),
    sectorHintsJson: JSON.stringify(sectorHints),
    adLinksJson: JSON.stringify(adLinks),
    evidenceExcerpt: boundedText(input.evidenceExcerpt, 500, 'evidenceExcerpt'),
    signalStatus: status,
    failureReason,
    nextAllowedAt: nextAllowedAt === null ? null : new Date(nextAllowedAt).toISOString(),
    runId: input.runId
  };
}

export async function persistDiscoveryObservation(db, input) {
  if (!db || typeof db.prepare !== 'function' || typeof db.batch !== 'function') {
    throw new TypeError('a D1-compatible database with prepare() and batch() is required');
  }
  const row = prepareDiscoveryObservation(input);
  const insert = db.prepare(`
    INSERT INTO pp_publisher_discovery_observations (
      observation_id, idempotency_key, host_key, source_url, canonical_url,
      observed_at, http_status, page_title, site_name, description,
      sector_hints_json, ad_links_json, evidence_excerpt, signal_status,
      failure_reason, run_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(idempotency_key) DO NOTHING
  `).bind(
    row.observationId, row.idempotencyKey, row.hostKey, row.sourceUrl,
    row.canonicalUrl, row.observedAt, row.httpStatus, row.pageTitle,
    row.siteName, row.description, row.sectorHintsJson, row.adLinksJson,
    row.evidenceExcerpt, row.signalStatus, row.failureReason, row.runId
  );

  const hostState = db.prepare(`
    INSERT INTO pp_publisher_discovery_host_state (
      host_key, last_attempt_at, next_allowed_at, attempt_count,
      failure_count, last_failure_reason, last_run_id, updated_at
    ) VALUES (?, ?, ?, 1, ?, ?, ?, ?)
    ON CONFLICT(host_key) DO UPDATE SET
      last_attempt_at = excluded.last_attempt_at,
      next_allowed_at = excluded.next_allowed_at,
      attempt_count = MIN(100, pp_publisher_discovery_host_state.attempt_count + 1),
      failure_count = CASE
        WHEN excluded.failure_count = 1
        THEN MIN(100, pp_publisher_discovery_host_state.failure_count + 1)
        ELSE 0
      END,
      last_failure_reason = excluded.last_failure_reason,
      last_run_id = excluded.last_run_id,
      updated_at = excluded.updated_at
  `).bind(
    row.hostKey,
    row.observedAt,
    row.nextAllowedAt,
    row.failureReason ? 1 : 0,
    row.failureReason,
    row.runId,
    row.observedAt
  );

  const results = await db.batch([insert, hostState]);
  const inserted = Number(results?.[0]?.meta?.changes ?? results?.[0]?.changes ?? 0) > 0;
  return { inserted, hostStateUpdated: true, hostKey: row.hostKey, idempotencyKey: row.idempotencyKey };
}
