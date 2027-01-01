import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const migration = readFileSync(new URL("../migrations/20270103_remove_campaign_budget_column.sql", import.meta.url), "utf8");
const worker = readFileSync(new URL("../worker.js", import.meta.url), "utf8");

test("campaign budget migration removes only budget_text and preserves campaign records and indexes", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`
      CREATE TABLE pp_campaigns (
        id TEXT PRIMARY KEY, conversation_id TEXT NOT NULL, listing_id TEXT NOT NULL,
        advertiser_id TEXT NOT NULL, publisher_id TEXT NOT NULL, title TEXT NOT NULL,
        deliverables TEXT NOT NULL, budget_text TEXT, start_date TEXT, end_date TEXT,
        status TEXT NOT NULL DEFAULT 'proposed',
        impressions INTEGER, clicks INTEGER, publisher_report TEXT, advertiser_feedback TEXT,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX pp_campaigns_advertiser_idx ON pp_campaigns(advertiser_id, updated_at);
      CREATE INDEX pp_campaigns_publisher_idx ON pp_campaigns(publisher_id, updated_at);
      INSERT INTO pp_campaigns(id,conversation_id,listing_id,advertiser_id,publisher_id,title,deliverables,budget_text)
      VALUES('campaign-1','conversation-1','listing-1','advertiser-1','publisher-1','Launch','Two posts','EUR 100');
    `);
    db.exec(migration);
    const columns = db.prepare("PRAGMA table_info('pp_campaigns')").all().map(row => row.name);
    assert.equal(columns.includes("budget_text"), false);
    for (const name of ["id","conversation_id","listing_id","advertiser_id","publisher_id","title","deliverables","start_date","end_date","status","impressions","clicks"]) assert.ok(columns.includes(name));
    assert.deepEqual({ ...db.prepare("SELECT id,title,deliverables,status FROM pp_campaigns WHERE id='campaign-1'").get() }, {
      id:"campaign-1",title:"Launch",deliverables:"Two posts",status:"proposed"
    });
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='pp_campaigns_advertiser_idx'").get()?.name,"pp_campaigns_advertiser_idx");
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='pp_campaigns_publisher_idx'").get()?.name,"pp_campaigns_publisher_idx");
  } finally { db.close(); }
});

test("campaign API neither reads, returns, nor writes the legacy budget field", () => {
  assert.doesNotMatch(worker, /budget_text/i);
  assert.match(worker, /INSERT INTO pp_campaigns\(id,conversation_id,listing_id,advertiser_id,publisher_id,title,deliverables,start_date,end_date,status\)/);
  assert.match(worker, /c\.title,c\.deliverables,c\.start_date,c\.end_date,c\.status/);
});
