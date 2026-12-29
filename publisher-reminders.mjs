const DAY_MS = 24 * 60 * 60 * 1000;

function utcTimestamp(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const normalized = value.trim().includes("T")
    ? value.trim()
    : value.trim().replace(" ", "T") + "Z";
  const timestamp = Date.parse(normalized);
  return Number.isFinite(timestamp) ? timestamp : null;
}

/**
 * Return a reminder only for the authenticated publisher's own confirmed listing.
 * Days 16–19 are measured from the server-recorded confirmation timestamp.
 * This function is presentation-only: it sends nothing and writes no data.
 */
export function availabilityRenewalReminder(listing, now = new Date()) {
  if (!listing || listing.availability_status !== "confirmed") return null;
  const confirmedAt = utcTimestamp(listing.availability_confirmed_at);
  const expiresAt = utcTimestamp(listing.availability_expires_at);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!confirmedAt || !expiresAt || !Number.isFinite(nowMs) || expiresAt <= confirmedAt) return null;
  if (nowMs < confirmedAt) return null;
  if (expiresAt <= nowMs) return { status: "expired", daysRemaining: 0 };
  const daysSinceConfirmation = Math.floor((nowMs - confirmedAt) / DAY_MS);
  if (daysSinceConfirmation < 16 || daysSinceConfirmation > 19) return null;
  return {
    status: "renewal_due",
    daysSinceConfirmation,
    daysRemaining: Math.max(1, Math.ceil((expiresAt - nowMs) / DAY_MS))
  };
}
