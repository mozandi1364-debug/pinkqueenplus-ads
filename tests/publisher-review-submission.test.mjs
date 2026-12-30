import test from "node:test";
import assert from "node:assert/strict";
import { createPublisherReviewSubmissionService } from "../publisher-review-submission.mjs";

const now = Date.parse("2026-12-30T00:00:00.000Z");
const request = new Request("https://example.test/api/admin/reviews", { method: "POST" });
const envelope = {
  schema: "pinkqueenplus.publisher-human-review/1.0",
  opportunity_id: "opp_12345678",
  source_version: 4,
  decision: "approved",
  reviewer_ref: "attacker_chosen_ref",
  reviewed_at: "2026-12-29T12:00:00.000Z",
  ownership_review: "approved",
  moderation_review: "approved",
  availability_review: "unconfirmed",
  availability_confirmed_at: null,
  availability_expires_at: null,
  advertiser_contact: "authorized"
};
const setup = (overrides = {}) => {
  const calls = { persisted: [], moderator: 0, owner: 0 };
  const service = createPublisherReviewSubmissionService({
    authenticateModerator: async () => { calls.moderator++; return { authenticated: true, role: "moderator", identityType: "shared_admin_key", ref: "shared_admin_key" }; },
    loadCurrentOpportunity: async id => id === "opp_12345678" ? { opportunityId: id, sourceVersion: 4 } : null,
    verifyPublisherAvailability: async () => { calls.owner++; return { authenticated: true, ownerMatches: true, confirmed: true, confirmedAt: "2026-12-29T12:00:00.000Z", expiresAt: "2027-01-18T12:00:00.000Z" }; },
    persistReview: async record => { calls.persisted.push(record); return { reviewId: "review_12345678" }; },
    clock: () => now,
    ...overrides
  });
  return { service, calls };
};

test("uses moderator identity and publisher availability from trusted server callbacks", async () => {
  const { service, calls } = setup();
  const result = await service({ request, envelope });
  assert.equal(result.accepted, true);
  assert.equal(calls.persisted.length, 1);
  assert.equal(calls.persisted[0].reviewerRef, "shared_admin_key");
  assert.equal(calls.persisted[0].actorType, "shared_admin_key");
  assert.equal(calls.persisted[0].reviewedAt, "2026-12-30T00:00:00.000Z");
  assert.equal(calls.persisted[0].auditEvent.actor.type, "shared_admin_key");
  assert.equal(calls.persisted[0].auditEvent.occurred_at, "2026-12-30T00:00:00.000Z");
  assert.equal(calls.persisted[0].availabilityConfirmedAt, "2026-12-29T12:00:00.000Z");
  assert.equal(calls.persisted[0].availabilityExpiresAt, "2027-01-18T12:00:00.000Z");
});

test("rejects missing moderator authentication without loading or persisting", async () => {
  const { service, calls } = setup({ authenticateModerator: async () => null });
  const result = await service({ request, envelope });
  assert.equal(result.status, 403);
  assert.equal(calls.owner, 0);
  assert.equal(calls.persisted.length, 0);
});

test("rejects missing owner confirmation and never persists", async () => {
  const { service, calls } = setup({ verifyPublisherAvailability: async () => ({ authenticated: true, ownerMatches: false, confirmed: false }) });
  const result = await service({ request, envelope });
  assert.equal(result.status, 403);
  assert.equal(calls.persisted.length, 0);
});

test("rejects stale opportunity versions and never persists", async () => {
  const { service, calls } = setup({ loadCurrentOpportunity: async id => ({ opportunityId: id, sourceVersion: 5 }) });
  const result = await service({ request, envelope });
  assert.equal(result.accepted, false);
  assert.equal(result.status, 400);
  assert.equal(calls.persisted.length, 0);
});

test("rejects a non-moderator role even when the session is authenticated", async () => {
  const { service, calls } = setup({ authenticateModerator: async () => ({ authenticated: true, role: "publisher", identityType: "individual_moderator", ref: "reviewer_123456" }) });
  const result = await service({ request, envelope });
  assert.equal(result.status, 403);
  assert.equal(calls.persisted.length, 0);
});

test("does not persist rejected moderation or ownership decisions", async () => {
  const { service, calls } = setup();
  const result = await service({ request, envelope: { ...envelope, moderation_review: "pending" } });
  assert.equal(result.status, 400);
  assert.equal(calls.persisted.length, 0);
});
