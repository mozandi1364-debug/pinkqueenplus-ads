export const PUBLISHER_DISCOVERY_RETENTION_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function planExpiredPublisherDiscoveryObservations(rows, {
  now = Date.now(),
  retentionDays = PUBLISHER_DISCOVERY_RETENTION_DAYS,
  maxRows = 10000
} = {}) {
  if (!Array.isArray(rows) || rows.length > maxRows) throw new TypeError("rows must be a bounded array");
  if (!Number.isFinite(now)) throw new TypeError("now must be a finite timestamp");
  if (!Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) {
    throw new TypeError("retentionDays must be between 1 and 365");
  }
  const cutoff = now - retentionDays * DAY_MS;
  const expiredObservationIds = [];
  for (const row of rows) {
    if (!row || typeof row.observation_id !== "string" || !row.observation_id) continue;
    const observedAt = Date.parse(row.observed_at);
    if (Number.isFinite(observedAt) && observedAt < cutoff) expiredObservationIds.push(row.observation_id);
  }
  return {
    mode: "dry_run_only",
    retentionDays,
    cutoff: new Date(cutoff).toISOString(),
    scannedRows: rows.length,
    expiredCount: expiredObservationIds.length,
    expiredObservationIds
  };
}
