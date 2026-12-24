import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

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
});

test("both-role account can submit a listing for moderation", async () => {
  const { response, mock } = await submitListing("both");
  assert.equal(response.status, 201);
  assert.equal(mock.writes.filter(x => x.sql.includes("INSERT INTO pp_listings")).length, 1);
});
