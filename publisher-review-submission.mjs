import { buildPublisherReviewAuditEvent } from "./publisher-review-audit.mjs";
import { validatePublisherHumanReview } from "./publisher-human-review.mjs";

// Server integration boundary. All trust-bearing callbacks must be supplied by
// the Worker module, never from request JSON or browser-provided configuration.
export function createPublisherReviewSubmissionService({
  authenticateModerator,
  loadCurrentOpportunity,
  verifyPublisherAvailability,
  persistReview,
  clock = () => Date.now()
}) {
  if (typeof authenticateModerator !== "function" ||
      typeof loadCurrentOpportunity !== "function" ||
      typeof verifyPublisherAvailability !== "function" ||
      typeof persistReview !== "function") {
    throw new TypeError("Trusted server callbacks are required.");
  }

  return async function submitReview({ request, envelope }) {
    const moderator = await authenticateModerator(request);
    if (!moderator || moderator.authenticated !== true || moderator.role !== "moderator" ||
        !["individual_moderator", "shared_admin_key"].includes(moderator.identityType) ||
        typeof moderator.ref !== "string" ||
        !/^[A-Za-z0-9_-]{8,100}$/.test(moderator.ref)) {
      return { accepted: false, status: 403, reasons: ["Authenticated moderator access is required."] };
    }

    if (!envelope || typeof envelope !== "object" || Array.isArray(envelope)) {
      return { accepted: false, status: 400, reasons: ["A review envelope is required."] };
    }

    const current = await loadCurrentOpportunity(envelope.opportunity_id);
    if (!current || !Number.isSafeInteger(current.sourceVersion) ||
        typeof current.opportunityId !== "string" ||
        current.opportunityId !== envelope.opportunity_id) {
      return { accepted: false, status: 404, reasons: ["The current opportunity was not found."] };
    }

    const publisherConfirmation = await verifyPublisherAvailability(request, current);
    if (!publisherConfirmation || publisherConfirmation.authenticated !== true ||
        publisherConfirmation.ownerMatches !== true ||
        publisherConfirmation.confirmed !== true ||
        typeof publisherConfirmation.confirmedAt !== "string" ||
        typeof publisherConfirmation.expiresAt !== "string") {
      return { accepted: false, status: 403, reasons: ["A separately authenticated owner availability confirmation is required."] };
    }

    // Identity and availability values are taken from trusted server callbacks,
    // not from the untrusted envelope submitted by the browser.
    const serverNow = Number(clock());
    const trustedEnvelope = {
      ...envelope,
      reviewer_ref: moderator.ref,
      reviewed_at: new Date(serverNow).toISOString(),
      availability_review: "publisher_confirmed",
      availability_confirmed_at: publisherConfirmation.confirmedAt,
      availability_expires_at: publisherConfirmation.expiresAt
    };
    const validation = validatePublisherHumanReview(
      trustedEnvelope,
      { opportunityId: current.opportunityId, sourceVersion: current.sourceVersion },
      { authenticated: true, role: "moderator" },
      serverNow
    );
    if (!validation.valid) return { accepted: false, status: 400, reasons: validation.reasons };

    const saved = await persistReview({
      opportunityId: current.opportunityId,
      sourceVersion: current.sourceVersion,
      reviewerRef: moderator.ref,
      reviewedAt: trustedEnvelope.reviewed_at,
      actorType: moderator.identityType,
      decision: trustedEnvelope.decision,
      ownershipReview: trustedEnvelope.ownership_review,
      moderationReview: trustedEnvelope.moderation_review,
      availabilityConfirmedAt: publisherConfirmation.confirmedAt,
      availabilityExpiresAt: publisherConfirmation.expiresAt,
      advertiserContact: trustedEnvelope.advertiser_contact,
      reviewNote: trustedEnvelope.review_note || "",
      auditEvent: buildPublisherReviewAuditEvent({
        opportunityId: current.opportunityId,
        sourceVersion: current.sourceVersion,
        actorType: moderator.identityType,
        actorRef: moderator.ref,
        decision: trustedEnvelope.decision,
        ownershipReview: trustedEnvelope.ownership_review,
        moderationReview: trustedEnvelope.moderation_review,
        advertiserContact: trustedEnvelope.advertiser_contact,
        availabilityConfirmedAt: publisherConfirmation.confirmedAt,
        availabilityExpiresAt: publisherConfirmation.expiresAt,
        reviewNote: trustedEnvelope.review_note || ""
      }, serverNow)
    });
    return { accepted: true, status: 201, reviewId: saved?.reviewId || null };
  };
}
