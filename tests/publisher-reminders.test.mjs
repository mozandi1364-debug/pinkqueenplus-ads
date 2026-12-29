import test from "node:test";
import assert from "node:assert/strict";
import { availabilityRenewalReminder } from "../publisher-reminders.mjs";

const listing = {
  availability_status: "confirmed",
  availability_confirmed_at: "2026-12-01 12:00:00",
  availability_expires_at: "2026-12-21 12:00:00"
};

test("shows reminders only during confirmation days 16 through 19", () => {
  for (const day of [16, 17, 18, 19]) {
    const now = new Date(Date.parse("2026-12-01T12:00:00Z") + day * 86400000);
    const result = availabilityRenewalReminder(listing, now);
    assert.equal(result.status, "renewal_due");
    assert.equal(result.daysSinceConfirmation, day);
  }
  for (const day of [0, 15]) {
    const now = new Date(Date.parse("2026-12-01T12:00:00Z") + day * 86400000);
    assert.equal(availabilityRenewalReminder(listing, now), null);
  }
  const expiryDay = availabilityRenewalReminder(listing, new Date("2026-12-21T12:00:00Z"));
  assert.deepEqual(expiryDay, { status: "expired", daysRemaining: 0 });
});

test("expired confirmed availability is identified without sending anything", () => {
  const result = availabilityRenewalReminder(listing, new Date("2026-12-22T12:00:00Z"));
  assert.deepEqual(result, { status: "expired", daysRemaining: 0 });
});

test("unconfirmed, unavailable, incomplete, and invalid records fail closed", () => {
  assert.equal(availabilityRenewalReminder({ ...listing, availability_status: "unconfirmed" }, new Date("2026-12-18T12:00:00Z")), null);
  assert.equal(availabilityRenewalReminder({ ...listing, availability_status: "unavailable" }, new Date("2026-12-18T12:00:00Z")), null);
  assert.equal(availabilityRenewalReminder({ ...listing, availability_confirmed_at: null }, new Date("2026-12-18T12:00:00Z")), null);
  assert.equal(availabilityRenewalReminder({ ...listing, availability_expires_at: "not-a-date" }, new Date("2026-12-18T12:00:00Z")), null);
  assert.equal(availabilityRenewalReminder(listing, new Date("2026-11-30T12:00:00Z")), null);
});
