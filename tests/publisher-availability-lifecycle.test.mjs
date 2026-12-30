import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker from "../worker.js";

const migration = readFileSync("migrations/20261229_publisher_availability_lifecycle.sql", "utf8");
const source = readFileSync("worker.js", "utf8");

test("availability migration defaults every existing listing to unconfirmed", () => {
  assert.match(migration, /availability_status TEXT NOT NULL DEFAULT 'unconfirmed'/);
  assert.match(migration, /'unconfirmed','confirmed','unavailable'/);
  assert.match(migration, /availability_expires_at TEXT/);
});

test("public and both matching routes require explicit, unexpired availability", () => {
  const ordinaryStart = source.indexOf('if (path === "/api/matching/preview" && request.method === "POST")');
  const semanticStart = source.indexOf('if (path === "/api/matching/semantic-preview" && request.method === "POST")');
  const listingsStart = source.indexOf('if (path === "/api/listings" && request.method === "GET")');
  const detailStart = source.indexOf('const publicListingMatch = path.match');
  const ordinary = source.slice(ordinaryStart, semanticStart);
  const semantic = source.slice(semanticStart, listingsStart);
  const publicListings = source.slice(listingsStart, detailStart);
  const publicDetail = source.slice(detailStart, source.indexOf('if (path === "/api/listings" && request.method === "POST")', detailStart));
  for (const route of [ordinary, semantic, publicListings, publicDetail]) {
    assert.match(route, /availability_status='confirmed'/);
    assert.match(route, /availability_expires_at IS NOT NULL/);
    assert.match(route, /julianday\([^)]*availability_expires_at[^)]*\)>julianday\('now'\)/);
  }
});

function makeDb({ role = "publisher", listing = { id: "a".repeat(32) }, action = "confirm" } = {}) {
  const calls = [];
  const db = {
    prepare(sql) {
      return {
        bind(...values) {
          return {
            async first() {
              calls.push({ kind: "first", sql, values });
              if (sql.includes("SELECT u.id,u.email,u.display_name,u.role")) return { id: "publisher-1", role };
              if (sql.includes("INSERT INTO pp_rate_limits")) return { count: 1 };
              if (sql.includes("SELECT id FROM pp_listings")) return listing;
              if (sql.includes("SELECT availability_status")) return {
                availability_status: "confirmed",
                availability_confirmed_at: "2026-12-29 12:00:00",
                availability_expires_at: "2027-01-18 12:00:00"
              };
              throw new Error("Unexpected first SQL: " + sql);
            },
            async run() {
              calls.push({ kind: "run", sql, values });
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  return { db, calls };
}

async function request(action = "confirm", token = "valid-session") {
  return new Request("https://api.test/api/listings/" + "a".repeat(32) + "/availability", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: "Bearer " + token,
      "CF-Connecting-IP": "192.0.2.10"
    },
    body: JSON.stringify({ action })
  });
}

test("publisher can confirm availability for 20 days and the action is audited", async () => {
  const { db, calls } = makeDb();
  const response = await worker.fetch(await request("confirm"), { DB: db }, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.listingId, "a".repeat(32));
  assert.equal(body.renewalWindowDays, 20);
  assert.equal(body.availability_status, "confirmed");
  const update = calls.find(call => call.kind === "run" && call.sql.startsWith("UPDATE pp_listings"));
  assert.match(update.sql, /availability_expires_at=datetime\('now','\+20 days'\)/);
  assert.ok(calls.some(call => call.kind === "run" && call.values.includes("listing.availability_confirmed")));
});

test("publisher can withdraw availability and the listing is marked unavailable", async () => {
  const { db, calls } = makeDb();
  const response = await worker.fetch(await request("withdraw"), { DB: db }, {});
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.availability_status, "unavailable");
  const update = calls.find(call => call.kind === "run" && call.sql.startsWith("UPDATE pp_listings"));
  assert.match(update.sql, /availability_expires_at=NULL/);
  assert.ok(calls.some(call => call.kind === "run" && call.values.includes("listing.availability_withdrawn")));
});

test("advertisers cannot alter publisher availability", async () => {
  const { db, calls } = makeDb({ role: "advertiser" });
  const response = await worker.fetch(await request("confirm"), { DB: db }, {});
  assert.equal(response.status, 403);
  assert.equal(calls.some(call => call.sql?.startsWith("UPDATE pp_listings")), false);
});

test("availability cannot be confirmed for another person's or unverified listing", async () => {
  const { db, calls } = makeDb({ listing: null });
  const response = await worker.fetch(await request("confirm"), { DB: db }, {});
  assert.equal(response.status, 404);
  assert.equal(calls.some(call => call.sql?.startsWith("UPDATE pp_listings")), false);
});

test("availability action is validated", async () => {
  const { db, calls } = makeDb();
  const response = await worker.fetch(await request("extend"), { DB: db }, {});
  assert.equal(response.status, 400);
  assert.equal(calls.some(call => call.sql?.startsWith("UPDATE pp_listings")), false);
});


test("private publisher listing response includes ownership state for safe renewal controls", () => {
  assert.match(source, /SELECT id,title,category,country,media_format,language,monthly_reach,metrics_status,status,owner_verification_status,availability_status,availability_confirmed_at,availability_expires_at,rejection_reason,created_at FROM pp_listings WHERE owner_id=\?/);
});


test("public publisher profiles expose and count only confirmed, unexpired listings", () => {
  const profileStart = source.indexOf('const publisherProfileMatch');
  const profileEnd = source.indexOf('const trackedRedirectMatch', profileStart);
  const profileRoute = source.slice(profileStart, profileEnd);
  assert.match(profileRoute, /l\\.availability_status='confirmed'/);
  assert.match(profileRoute, /l\\.availability_expires_at IS NOT NULL/);
  assert.match(profileRoute, /julianday\\(l\\.availability_expires_at\\)>julianday\\('now'\\)/);
  assert.match(profileRoute, /availability_status='confirmed'/);
  assert.match(profileRoute, /availability_expires_at IS NOT NULL/);
  assert.match(profileRoute, /julianday\\(availability_expires_at\\)>julianday\\('now'\\)/);
});
