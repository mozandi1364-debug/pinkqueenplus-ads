import test from "node:test";
import assert from "node:assert/strict";
import { validatePublisherHumanReview } from "../publisher-human-review.mjs";

const now = Date.parse("2026-12-30T00:00:00.000Z");
const expected = { opportunityId: "opp_12345678", sourceVersion: 4 };
const context = { authenticated: true, role: "moderator" };
const envelope = {
  schema: "pinkqueenplus.publisher-human-review/1.0",
  opportunity_id: "opp_12345678",
  source_version: 4,
  decision: "approved",
  reviewer_ref: "reviewer_123456",
  reviewed_at: "2026-12-29T12:00:00.000Z",
  ownership_review: "approved",
  moderation_review: "approved",
  availability_review: "publisher_confirmed",
  availability_confirmed_at: "2026-12-29T12:00:00.000Z",
  availability_expires_at: "2027-01-18T12:00:00.000Z",
  advertiser_contact: "authorized",
  review_note: "Evidence reviewed."
};

test("accepts a complete review envelope only with moderator-authenticated context", () => {
  assert.deepEqual(validatePublisherHumanReview(envelope, expected, context, now), { valid: true, reasons: [] });
});

test("rejects publisher-controlled claims without trusted moderator context", () => {
  const result = validatePublisherHumanReview(envelope, expected, null, now);
  assert.equal(result.valid, false);
  assert.ok(result.reasons.some(reason => reason.includes("moderator-authenticated")));
});

test("rejects stale source versions and mismatched opportunity IDs", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, source_version: 3 }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, opportunity_id: "opp_other123" }, expected, context, now).valid, false);
});

test("rejects pending or rejected ownership and moderation decisions", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, ownership_review: "pending" }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, decision: "needs_more_evidence" }, expected, context, now).valid, false);
});

test("requires a separate current publisher availability confirmation", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, availability_review: "unconfirmed" }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, availability_expires_at: "2026-12-29T23:59:59.000Z" }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, availability_confirmed_at: "2027-01-01T00:00:00.000Z" }, expected, context, now).valid, false);
});

test("rejects future review timestamps and malformed date values", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, reviewed_at: "2027-01-01T00:00:00.000Z" }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, reviewed_at: "Dec 29 2026" }, expected, context, now).valid, false);
});

test("rejects unapproved contact permission and unexpected private fields", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, advertiser_contact: "not_authorized" }, expected, context, now).valid, false);
  assert.equal(validatePublisherHumanReview({ ...envelope, email: "private@example.test" }, expected, context, now).valid, false);
});

test("accepts valid ISO timezone offsets and rejects malformed offsets", () => {
  assert.equal(validatePublisherHumanReview({ ...envelope, reviewed_at: "2026-12-29T12:00:00+03:30" }, expected, context, now).valid, true);
  assert.equal(validatePublisherHumanReview({ ...envelope, reviewed_at: "2026-12-29T12:00:00+99:99" }, expected, context, now).valid, false);
});
