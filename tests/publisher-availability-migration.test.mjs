import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const migration = readFileSync(
  new URL("../migrations/20261229_publisher_availability_lifecycle.sql", import.meta.url),
  "utf8"
);

test("availability migration is valid and keeps legacy listings unconfirmed", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE pp_listings (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL,
        owner_verification_status TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      INSERT INTO pp_listings (id,status,owner_verification_status)
      VALUES ('legacy-active','active','verified'),
             ('legacy-pending','pending','pending');
    `);
    db.exec(migration);

    const columns = db.prepare("PRAGMA table_info(pp_listings)").all().map(row => row.name);
    assert.ok(columns.includes("availability_status"));
    assert.ok(columns.includes("availability_confirmed_at"));
    assert.ok(columns.includes("availability_expires_at"));

    const legacy = db.prepare("SELECT availability_status,availability_confirmed_at,availability_expires_at FROM pp_listings WHERE id='legacy-active'").get();
    assert.equal(legacy.availability_status, "unconfirmed");
    assert.equal(legacy.availability_confirmed_at, null);
    assert.equal(legacy.availability_expires_at, null);

    const index = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='pp_listings_availability_expiry'").get();
    assert.ok(index);

    const eligibleBeforeOwnerConfirmation = db.prepare(`
      SELECT COUNT(*) AS count FROM pp_listings
      WHERE status='active' AND owner_verification_status='verified'
        AND availability_status='confirmed'
        AND availability_expires_at IS NOT NULL
        AND julianday(availability_expires_at)>julianday('now')
    `).get().count;
    assert.equal(eligibleBeforeOwnerConfirmation, 0);

    db.prepare(`
      UPDATE pp_listings SET availability_status='confirmed',
        availability_confirmed_at=CURRENT_TIMESTAMP,
        availability_expires_at=datetime('now','+20 days')
      WHERE id='legacy-active'
    `).run();

    const eligibleAfterOwnerConfirmation = db.prepare(`
      SELECT COUNT(*) AS count FROM pp_listings
      WHERE status='active' AND owner_verification_status='verified'
        AND availability_status='confirmed'
        AND availability_expires_at IS NOT NULL
        AND julianday(availability_expires_at)>julianday('now')
    `).get().count;
    assert.equal(eligibleAfterOwnerConfirmation, 1);

    assert.throws(() => db.prepare("UPDATE pp_listings SET availability_status='unknown' WHERE id='legacy-active'").run());
  } finally {
    db.close();
  }
});
