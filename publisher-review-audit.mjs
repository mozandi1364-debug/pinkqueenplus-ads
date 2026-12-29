const safeRef = value => typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(value);
  ? value.replaceAll(String.fromCharCode(13), " ").replaceAll(String.fromCharCode(10), " ").replaceAll(String.fromCharCode(9), " ").replace(/[<>]/g, "").slice(0, max)
  ? value.replace(/[\\r\\n\\t]/g, " ").replace(/[<>]/g, "").slice(0, max)
  : "";

export function buildPublisherReviewAuditEvent(input, now = Date.now()) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new TypeError("Audit event input is required.");
  if (!safeRef(input.opportunityId)) throw new TypeError("A valid opportunity reference is required.");
  if (!Number.isSafeInteger(input.sourceVersion) || input.sourceVersion < 1) throw new TypeError("A valid source version is required.");
  if (!["individual_moderator", "shared_admin_key"].includes(input.actorType)) throw new TypeError("A supported actor type is required.");
  if (!safeRef(input.actorRef)) throw new TypeError("A valid actor reference is required.");
  if (!["approved", "rejected", "needs_more_evidence"].includes(input.decision)) throw new TypeError("A valid review decision is required.");
  if (!["approved", "rejected", "pending"].includes(input.ownershipReview)) throw new TypeError("A valid ownership decision is required.");
  if (!["approved", "rejected", "pending"].includes(input.moderationReview)) throw new TypeError("A valid moderation decision is required.");
  if (!["authorized", "not_authorized"].includes(input.advertiserContact)) throw new TypeError("A valid contact permission state is required.");
  if (!Number.isFinite(Number(now))) throw new TypeError("A valid server timestamp is required.");

  return Object.freeze({
    schema: "pinkqueenplus.audit-event/1.0",
    event_type: "publisher.opportunity_reviewed",
    occurred_at: new Date(Number(now)).toISOString(),
    actor: Object.freeze({ type: input.actorType, ref: input.actorRef }),
    target: Object.freeze({ type: "publisher_opportunity", ref: input.opportunityId, source_version: input.sourceVersion }),
    outcome: Object.freeze({
      decision: input.decision,
      ownership_review: input.ownershipReview,
      moderation_review: input.moderationReview,
      advertiser_contact: input.advertiserContact
    }),
    availability: Object.freeze({
      confirmed_at: input.availabilityConfirmedAt,
      expires_at: input.availabilityExpiresAt
    }),
    note: safeText(input.reviewNote)
  });
}
