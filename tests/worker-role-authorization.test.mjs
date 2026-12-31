import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  ownershipEvidenceUrl: "https://publisher.example.invalid/ownership-proof",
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


import { encodeBase32, generateTotp, encryptTotpSecret } from "../auth/totp.mjs";

async function testPasswordHash(password,salt) {
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
  const bits=await crypto.subtle.deriveBits({name:"PBKDF2",salt:new TextEncoder().encode(salt),iterations:100000,hash:"SHA-256"},key,256);
  return Array.from(new Uint8Array(bits),x=>x.toString(16).padStart(2,"0")).join("");
}

function moderatorMockDb({user,encryptedSecret}) {
  const writes=[];
  const calls=[];
  const DB={
    prepare(sql){
      let params=[];
      const statement={
        bind(...values){params=values;return statement;},
        async first(){
          calls.push({sql,params});
          if(sql.startsWith("INSERT INTO pp_rate_limits")) return {count:1};
          if(sql.includes("FROM pp_users u") && sql.includes("JOIN pp_moderator_access")) return user;
          if(sql.includes("SELECT enabled_at FROM pp_user_mfa")) return {enabled_at:"2026-12-01T00:00:00.000Z"};
          if(sql.startsWith("UPDATE pp_mfa_challenges SET attempts")) return {user_id:user.id,attempts:1};
          if(sql.includes("SELECT secret_ciphertext,last_counter FROM pp_user_mfa")) return {secret_ciphertext:encryptedSecret,last_counter:-1};
          if(sql.includes("FROM pp_moderator_sessions s")) return {id:user.id,email:user.email,display_name:user.display_name};
          return null;
        },
        async run(){writes.push({sql,params});return {success:true,meta:{changes:1}};},
        async all(){return {results:[]};}
      };
      return statement;
    }
  };
  return {DB,writes,calls};
}

test("moderator API rejects legacy X-Admin-Key and unauthenticated requests",async()=>{
  const DB={prepare(sql){const statement={bind(){return statement;},async first(){if(sql.startsWith("INSERT INTO pp_rate_limits"))return {count:1};return null;},async run(){return {meta:{changes:1}};}};return statement;}};
  const response=await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/listings",{headers:{"X-Admin-Key":"legacy-secret"}}),{DB},{});
  assert.equal(response.status,401);
  assert.deepEqual(await response.json(),{error:"Moderator authentication required."});
});

test("moderator password plus TOTP creates an eight-hour cookie-ready session",async()=>{
  const password="Correct-Horse-Battery-9";
  const salt="moderator-test-salt";
  const secret=encodeBase32(new TextEncoder().encode("12345678901234567890"));
  const encryptionKey="31".repeat(32);
  const user={id:"moderator-test",email:"moderator@example.invalid",password_salt:salt,password_hash:await testPasswordHash(password,salt),display_name:"Test Moderator"};
  const encryptedSecret=await encryptTotpSecret(secret,encryptionKey);
  const mock=moderatorMockDb({user,encryptedSecret});
  const env={DB:mock.DB,MFA_ENCRYPTION_KEY:encryptionKey};
  const passwordResponse=await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/login",{
    method:"POST",headers:{"Content-Type":"application/json","Origin":"https://pinkqueenplus-ads-preview.pages.dev"},
    body:JSON.stringify({action:"password",email:user.email,password})
  }),env,{});
  assert.equal(passwordResponse.status,200);
  const challenge=(await passwordResponse.json()).challenge;
  assert.match(challenge,/^[a-f0-9]{64}$/);
  const {code}=await generateTotp(secret);
  const mfaResponse=await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/login",{
    method:"POST",headers:{"Content-Type":"application/json","Origin":"https://pinkqueenplus-ads-preview.pages.dev"},
    body:JSON.stringify({action:"mfa",challenge,code})
  }),env,{});
  assert.equal(mfaResponse.status,200);
  const result=await mfaResponse.json();
  assert.equal(result.authenticated,true);
  assert.match(result.token,/^[a-f0-9]{64}$/);
  assert.equal(mock.writes.some(x=>x.sql.includes("INSERT INTO pp_moderator_sessions")),true);
  const sessionResponse=await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/session",{
    headers:{Cookie:"__Host-pp_admin_session="+result.token}
  }),env,{});
  assert.equal(sessionResponse.status,200);
  assert.equal((await sessionResponse.json()).authenticated,true);
});

test("Pages preview origin is accepted only for the moderator authentication flow",async()=>{
  const response=await worker.fetch(new Request("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/admin/moderator/session",{
    headers:{Origin:"https://pinkqueenplus-ads-preview.pages.dev"}
  }),{DB:{prepare(){return {bind(){return this;},async first(){return null;}};}}},{});
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{authenticated:false});
});


test("moderator ownership verification records the authenticated moderator id, not a shared placeholder", () => {
  const source = readFileSync(new URL("../worker.js", import.meta.url), "utf8");
  const update = source.match(/UPDATE pp_listings SET owner_verification_status='verified'[\\s\\S]*?WHERE id=\\? AND ownership_evidence_url IS NOT NULL/);
  assert.ok(update, "owner verification update must exist");
  assert.match(update[0], /owner_verified_by=\\?/);
  assert.doesNotMatch(update[0], /owner_verified_by='moderator-key'/);
  assert.match(update[0], /\\.bind\\(method,body\\.note\\.trim\\(\\),actorId,ownerVerifyMatch\\[1\\]\\)/);
});
