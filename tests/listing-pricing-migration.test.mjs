import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const migration = readFileSync(new URL("../migrations/20270102_remove_legacy_listing_pricing.sql", import.meta.url), "utf8");

test("legacy listing pricing migration removes only the obsolete columns and preserves listing data", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE pp_users (id TEXT PRIMARY KEY);
      INSERT INTO pp_users (id) VALUES ('owner-1');
      CREATE TABLE pp_listings (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL REFERENCES pp_users(id),
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        category TEXT NOT NULL,
        country TEXT NOT NULL,
        contact TEXT NOT NULL,
        price_text TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        media_format TEXT,
        language TEXT,
        monthly_reach INTEGER,
        pricing_model TEXT NOT NULL DEFAULT 'free'
          CHECK(pricing_model IN ('free','fixed','cpm','package','barter','negotiable')),
        metrics_status TEXT NOT NULL DEFAULT 'not_provided'
      );
      CREATE INDEX pp_listings_owner ON pp_listings(owner_id, created_at DESC);
      INSERT INTO pp_listings
        (id, owner_id, title, description, category, country, contact, price_text, pricing_model, monthly_reach)
      VALUES ('listing-1', 'owner-1', 'Publisher', 'Description', 'Technology', 'Germany',
        'publisher@example.invalid', '€250 per placement', 'fixed', 12000);
    `);

    db.exec(migration);

    const columns = db.prepare("PRAGMA table_info('pp_listings')").all().map(column => column.name);
    assert.equal(columns.includes("price_text"), false);
    assert.equal(columns.includes("pricing_model"), false);
    assert.ok(columns.includes("monthly_reach"));
    assert.ok(columns.includes("status"));

    const listing = db.prepare("SELECT id, owner_id, title, monthly_reach FROM pp_listings WHERE id = ?").get("listing-1");
    assert.deepEqual({ ...listing }, {
      id: "listing-1",
      owner_id: "owner-1",
      title: "Publisher",
      monthly_reach: 12000
    });
    assert.equal(
      db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='pp_listings_owner'").get()?.name,
      "pp_listings_owner"
    );
  } finally {
    db.close();
  }
});
