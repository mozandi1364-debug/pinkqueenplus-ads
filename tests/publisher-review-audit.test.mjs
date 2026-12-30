import test from "node:test";
import assert from "node:assert/strict";
import { buildPublisherReviewAuditEvent } from "../publisher-review-audit.mjs";

const base = {
  opportunityId: "opp_12345678",
  sourceVersion: 3,
  actorType: "shared_admin_key",
  actorRef: "shared_admin_key",
  decision: "approved",
  ownershipReview: "approved",
  moderationReview: "approved",
  advertiserContact: "authorized",
  availabilityConfirmedAt: "2026-12-29T12:00:00.000Z",
  availabilityExpiresAt: "2027-01-18T12:00:00.000Z",
  reviewNote: "reviewed\r\nfor safety"
};

test("builds an allow-listed audit event with server time and explicit shared actor type", () => {
  const event = buildPublisherReviewAuditEvent(base, Date.parse("2026-12-30T00:00:00.000Z"));
  assert.equal(event.schema, "pinkqueenplus.audit-event/1.0");
  assert.equal(event.actor.type, "shared_admin_key");
  assert.equal(event.actor.ref, "shared_admin_key");
  assert.equal(event.occurred_at, "2026-12-30T00:00:00.000Z");
  assert.equal(event.target.source_version, 3);
  assert.equal(event.note, "reviewed  for safety");
  assert.equal(Object.hasOwn(event, "email"), false);
  assert.equal(Object.isFrozen(event), true);
});

test("rejects malformed or unsupported audit actors and outcomes", () => {
  assert.throws(() => buildPublisherReviewAuditEvent({ ...base, actorType: "administrator" }, Date.now()));
  assert.throws(() => buildPublisherReviewAuditEvent({ ...base, actorRef: "x" }, Date.now()));
  assert.throws(() => buildPublisherReviewAuditEvent({ ...base, decision: "pending" }, Date.now()));
  assert.throws(() => buildPublisherReviewAuditEvent({ ...base, sourceVersion: Number.MAX_SAFE_INTEGER + 1 }, Date.now()));
});
