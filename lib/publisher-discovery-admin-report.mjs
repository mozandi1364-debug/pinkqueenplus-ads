function redactContactDetails(value) {
  if (typeof value !== 'string') return value ?? null;
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, '[redacted email]')
    .replace(/\\+?\\d[\\d\\s().-]{6,}\\d/g, '[redacted phone]')
    .slice(0, 500);
}

export async function getPublisherDiscoveryAdminReport({ db, principal, limit = 1000 }) {
  if (principal?.authenticated !== true || principal?.role !== 'admin') {
    const error = new Error('administrator access required');
    error.status = 403;
    throw error;
  }
  if (!db || typeof db.prepare !== 'function') throw new TypeError('a D1-compatible database is required');
  if (!Number.isInteger(limit) || limit < 1 || limit > 10000) throw new TypeError('limit must be between 1 and 10000');

  const totals = await db.prepare(`
    WITH observations AS (
      SELECT COUNT(*) AS persisted_observations,
        SUM(CASE WHEN http_status BETWEEN 200 AND 399 THEN 1 ELSE 0 END) AS fetched,
        SUM(CASE WHEN failure_reason = 'robots_denied' THEN 1 ELSE 0 END) AS robots_blocks,
        SUM(CASE WHEN failure_reason IN ('http_error','http_4xx','http_5xx','rate_limited') THEN 1 ELSE 0 END) AS http_blocks,
        SUM(CASE WHEN failure_reason = 'timeout' THEN 1 ELSE 0 END) AS timeouts,
        SUM(CASE WHEN failure_reason IS NOT NULL AND failure_reason NOT IN
          ('robots_denied','http_error','http_4xx','http_5xx','rate_limited','timeout') THEN 1 ELSE 0 END) AS other_failures,
        SUM(CASE WHEN signal_status = 'needs_review' THEN 1 ELSE 0 END) AS review_queue,
        SUM(CASE WHEN signal_status = 'candidate' THEN 1 ELSE 0 END) AS candidates,
        SUM(CASE WHEN signal_status = 'verified_source'
          THEN (SELECT COUNT(*) FROM json_each(ad_links_json)) ELSE 0 END) AS human_verified_source_links,
        SUM((SELECT COUNT(*) FROM json_each(ad_links_json))) AS observed_ad_links,
        COUNT(*) - COUNT(DISTINCT host_key || '|' || source_url) AS repeated_host_url_observations
      FROM pp_publisher_discovery_observations
    ), attempts AS (
      SELECT COALESCE(SUM(attempt_count),0) AS tracked_host_attempts FROM pp_publisher_discovery_host_state
    )
    SELECT * FROM observations CROSS JOIN attempts
  `).first();
  const recent = await db.prepare(`
    SELECT observation_id,host_key,source_url,observed_at,http_status,page_title,site_name,
      evidence_excerpt,signal_status,failure_reason
    FROM pp_publisher_discovery_observations
    ORDER BY observed_at DESC, observation_id ASC LIMIT ?
  `).bind(limit).all();
  return {
    generatedAt: new Date().toISOString(),
    counts: {
      trackedHostAttempts:Number(totals?.tracked_host_attempts ?? 0),
      fetched:Number(totals?.fetched ?? 0),
      humanVerifiedSourceLinks:Number(totals?.human_verified_source_links ?? 0),
      observedAdLinks:Number(totals?.observed_ad_links ?? 0),
      repeatedHostUrlObservations:Number(totals?.repeated_host_url_observations ?? 0),
      robotsBlocks:Number(totals?.robots_blocks ?? 0),
      httpBlocks:Number(totals?.http_blocks ?? 0),
      timeouts:Number(totals?.timeouts ?? 0),
      otherFailures:Number(totals?.other_failures ?? 0),
      reviewQueue:Number(totals?.review_queue ?? 0),
      candidates:Number(totals?.candidates ?? 0),
      persistedObservations:Number(totals?.persisted_observations ?? 0)
    },
    observations:(recent?.results ?? []).map(row => ({
      observationId:row.observation_id,host:row.host_key,sourceUrl:row.source_url,
      observedAt:row.observed_at,httpStatus:row.http_status,
      pageTitle:redactContactDetails(row.page_title),
      siteName:redactContactDetails(row.site_name),
      evidenceExcerpt:redactContactDetails(row.evidence_excerpt),
      status:row.signal_status,failureReason:row.failure_reason
    }))
  };
}
