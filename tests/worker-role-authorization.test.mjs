import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import worker, { authActionLink } from "../worker.js";

const token = "a".repeat(64);
const listing = {
  title: "Test publisher listing",
  description: "A test description for a publisher media opportunity.",
  category: "technology",
  country: "Germany",
  contact: "publisher@example.invalid",
  mediaFormat: "newsletter",
  language: "en",
  audienceDescription: "A business technology readership.",
  pricingModel: "negotiable"
};

function makeEnv(role) {
  const writes = [];
  const calls = [];
  const DB = {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          calls.push({ kind: "first", sql, params });
          if (sql.includes("FROM pp_sessions")) {
            return { id: "test-user", email: "test@example.invalid", display_name: "Test User", role };
          }
          if (sql.startsWith("INSERT INTO pp_rate_limits")) return { count: 1 };
          return null;
        },
        async run() {
          writes.push({ sql, params });
          return { success: true, meta: { changes: 1 } };
        },
        async all() { return { results: [] }; }
      };
      return statement;
    }
  };
  return { env: { DB }, writes, calls };
}

async function submitListing(role, body = listing) {
  const mock = makeEnv(role);
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/listings", {
    method: "POST",
    headers: {
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const response = await worker.fetch(request, mock.env, {});
  return { response, mock };
}

test("advertiser-only account cannot submit a publisher listing, even if body claims publisher role", async () => {
  const { response, mock } = await submitListing("advertiser", { ...listing, role: "publisher" });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { error: "Only a publisher can submit an advertising listing." });
  assert.equal(mock.writes.some(x => x.sql.includes("INSERT INTO pp_listings")), false);
  assert.equal(mock.calls.some(x => x.sql.startsWith("INSERT INTO pp_rate_limits")), false);
});

test("publisher account can submit a listing for moderation", async () => {
  const { response, mock } = await submitListing("publisher");
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.listing.status, "pending");
  assert.equal(mock.writes.filter(x => x.sql.includes("INSERT INTO pp_listings")).length, 1);
  const insert = mock.writes.find(x => x.sql.includes("INSERT INTO pp_listings"));
  assert.doesNotMatch(insert.sql, /price_text|pricing_model/i, "Listing creation must rely on the schema default and never write legacy pricing fields.");
  assert.equal(insert.params.includes("negotiable"), false, "Listing creation must not persist a legacy pricing label.");
});

test("both-role account can submit a listing for moderation", async () => {
  const { response, mock } = await submitListing("both");
  assert.equal(response.status, 201);
  assert.equal(mock.writes.filter(x => x.sql.includes("INSERT INTO pp_listings")).length, 1);
});

function makeScopedEnv(userId, participants = ["publisher-1","advertiser-1"]) {
  const calls = [];
  const writes = [];
  const DB = {
    prepare(sql) {
      let params = [];
      const statement = {
        bind(...values) { params = values; return statement; },
        async first() {
          calls.push({ kind: "first", sql, params });
          if (sql.includes("FROM pp_sessions")) {
            return { id: userId, email: userId + "@example.invalid", display_name: userId, role: "advertiser" };
          }
          if (sql.includes("FROM pp_conversations WHERE id=? AND (advertiser_id=? OR publisher_id=?)")) {
            return params[0] === "b".repeat(32) && participants.includes(userId) ? { id: params[0] } : null;
          }
          return null;
        },
        async all() {
          calls.push({ kind: "all", sql, params });
          if (sql.includes("FROM pp_messages")) return { results: [{ id: "c".repeat(32), sender_id: "advertiser-1", sender_name: "advertiser-1", body: "private test", created_at: "2026-12-24T00:00:00Z", read_at: null }] };
          if (sql.includes("FROM pp_conversations c")) return { results: participants.includes(userId) ? [{ id: "b".repeat(32) }] : [] };
          if (sql.includes("FROM pp_listings WHERE owner_id=?")) return { results: [{ id: "d".repeat(32), title: "Private listing" }] };
          return { results: [] };
        },
        async run() { writes.push({ sql, params }); return { success: true, meta: { changes: 1 } }; }
      };
      return statement;
    }
  };
  return { env: { DB }, calls, writes };
}

async function scopedRequest(path, method, userId, mock) {
  const request = new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev" + path, {
    method,
    headers: { "Authorization": "Bearer " + token }
  });
  return worker.fetch(request, mock.env, {});
}

test("a non-participant cannot read another account's private conversation messages", async () => {
  const outsider = makeScopedEnv("outsider-1");
  const response = await scopedRequest("/api/conversations/" + "b".repeat(32) + "/messages", "GET", "outsider-1", outsider);
  assert.equal(response.status, 404);
  assert.equal(outsider.calls.some(x => x.sql.includes("FROM pp_messages")), false);
});

test("only conversation participants can read private messages", async () => {
  const participant = makeScopedEnv("advertiser-1");
  const response = await scopedRequest("/api/conversations/" + "b".repeat(32) + "/messages", "GET", "advertiser-1", participant);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).messages.length, 1);
  assert.equal(participant.calls.some(x => x.sql.includes("FROM pp_messages") && x.params[0] === "b".repeat(32)), true);
});

test("private conversation and publisher-listing queries are scoped to the authenticated account", async () => {
  const account = makeScopedEnv("publisher-1");
  const conversations = await scopedRequest("/api/conversations", "GET", "publisher-1", account);
  assert.equal(conversations.status, 200);
  const conversationQuery = account.calls.find(x => x.sql.includes("FROM pp_conversations c"));
  assert.deepEqual(conversationQuery.params, ["publisher-1","publisher-1","publisher-1"]);
  const listings = await scopedRequest("/api/my/listings", "GET", "publisher-1", account);
  assert.equal(listings.status, 200);
  const listingQuery = account.calls.find(x => x.sql.includes("FROM pp_listings WHERE owner_id=?"));
  assert.deepEqual(listingQuery.params, ["publisher-1"]);
});

test("PBKDF2 iterations stay within Cloudflare Web Crypto's 100,000-iteration limit", () => {
  const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const match = source.match(/iterations:\s*(\d+)/);
  assert.ok(match, "PBKDF2 iteration setting must be explicit");
  assert.ok(Number(match[1]) <= 100000, "Cloudflare Workers rejects PBKDF2 counts above 100,000");
});


test("verification and password-reset emails link to the active global Pages hostname", () => {
  const verification = authActionLink("verify-token", "verify_email");
  const reset = authActionLink("reset-token", "password_reset");
  assert.equal(verification, "https://pinkqueenplus-ads-global.pages.dev/?verify=verify-token#account");
  assert.equal(reset, "https://pinkqueenplus-ads-global.pages.dev/?reset=reset-token#account");
  assert.ok(!verification.includes("pinkqueenplus-ads-preview.pages.dev"));
  assert.ok(!reset.includes("pinkqueenplus-ads-preview.pages.dev"));
});

test("global Pages origin is allowed for moderator CORS preflight while hostile origins remain rejected", async () => {
  const allowed = await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/login", {
    method: "OPTIONS",
    headers: { Origin: "https://pinkqueenplus-ads-global.pages.dev" }
  }), {}, {});
  assert.equal(allowed.status, 204);
  assert.equal(allowed.headers.get("Access-Control-Allow-Origin"), "https://pinkqueenplus-ads-global.pages.dev");

  const hostile = await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/login", {
    method: "OPTIONS",
    headers: { Origin: "https://hostile.example" }
  }), {}, {});
  assert.equal(hostile.status, 403);
});
