const isoTimestamp = value => {
  if (typeof value !== "string" || value.length < 20) return false;
  if (value[4] !== "-" || value[7] !== "-" || value[10] !== "T" ||
      value[13] !== ":" || value[16] !== ":") return false;
  return Number.isFinite(Date.parse(value)) && /(?:Z|[+-][0-9]{2}:[0-9]{2})$/.test(value);
};

export function validatePublisherHumanReview(envelope, expected, trustedContext, now = Date.now()) {
  const reasons = [];
  if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
    return { valid: false, reasons: ["A review envelope is required."] };
  }
  const allowed = new Set([
    "schema", "opportunity_id", "source_version", "decision", "reviewer_ref", "reviewed_at",
    "ownership_review", "moderation_review", "availability_review", "availability_confirmed_at",
    "availability_expires_at", "advertiser_contact", "review_note"
  ]);
  for (const key of Object.keys(envelope)) if (!allowed.has(key)) reasons.push("Unsupported review field: " + key);
  if (envelope.schema !== "pinkqueenplus.publisher-human-review/1.0") reasons.push("Unsupported review schema.");
  if (!expected || envelope.opportunity_id !== expected.opportunityId ||
      !Number.isSafeInteger(expected.sourceVersion) || envelope.source_version !== expected.sourceVersion) {
    reasons.push("The review does not match the expected opportunity version.");
  }
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(envelope.opportunity_id || "")) reasons.push("A valid opaque opportunity ID is required.");
  if (!/^[A-Za-z0-9_-]{8,100}$/.test(envelope.reviewer_ref || "")) reasons.push("A valid opaque reviewer reference is required.");
  if (!Number.isSafeInteger(envelope.source_version) || envelope.source_version < 1) reasons.push("A positive safe source version is required.");
  if (!isoTimestamp(envelope.reviewed_at) || Date.parse(envelope.reviewed_at) > Number(now)) reasons.push("A valid non-future review timestamp is required.");
  if (!trustedContext || trustedContext.authenticated !== true || trustedContext.role !== "moderator") {
    reasons.push("A moderator-authenticated server context is required; client-supplied role claims are not accepted.");
  }
  if (envelope.decision !== "approved" || envelope.ownership_review !== "approved" ||
      envelope.moderation_review !== "approved") {
    reasons.push("Ownership and moderation must both be explicitly approved.");
  }
  if (envelope.availability_review !== "publisher_confirmed" ||
      !isoTimestamp(envelope.availability_confirmed_at) ||
      !isoTimestamp(envelope.availability_expires_at) ||
      Date.parse(envelope.availability_confirmed_at) > Number(now) ||
      Date.parse(envelope.availability_expires_at) <= Number(now) ||
      Date.parse(envelope.availability_confirmed_at) >= Date.parse(envelope.availability_expires_at)) {
    reasons.push("A separately authenticated publisher confirmation and later unexpired availability date are required.");
  }
  if (envelope.advertiser_contact !== "authorized") reasons.push("Explicit advertiser-contact authorization is required.");
  if (envelope.review_note !== undefined &&
      (typeof envelope.review_note !== "string" || envelope.review_note.length > 500)) {
    reasons.push("The review note must be plain text up to 500 characters.");
  }
  return { valid: reasons.length === 0, reasons };
}
