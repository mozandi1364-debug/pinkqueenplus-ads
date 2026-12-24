import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../worker.js";

function fakeEnv() {
  return {
    DB: {
      prepare(sql) {
        const statement = {
          bind() { return this; },
          first: async () => sql.includes("key_hash") ? ({ key_hash: "not-the-admin-key" }) : ({ count: 1 })
        };
        return statement;
      }
    }
  };
}

test("global prospect list endpoint is admin-only", async () => {
  const request = new Request("https://worker.test/api/admin/prospects/candidates");
  const response = await worker.fetch(request, fakeEnv());
  assert.equal(response.status, 403);
});

test("global prospect review endpoint is matched and admin-only", async () => {
  const request = new Request("https://worker.test/api/admin/prospects/candidates/prospect-123/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ reviewStatus: "reviewed" })
  });
  const response = await worker.fetch(request, fakeEnv());
  assert.equal(response.status, 403);
});

function authorizedEnv() {
  const adminKey = "test-admin-key";
  const keyHash = createHash("sha256").update(adminKey).digest("hex");
  let inserts = 0;
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        first: async () => {
          if (sql.includes("key_hash")) return { key_hash: keyHash };
          if (sql.includes("RETURNING count")) return { count: 1 };
          if (sql.includes("SELECT prospect_id")) return null;
          return null;
        },
        all: async () => ({ results: [] }),
        run: async () => ({ meta: { changes: 1 } })
      };
    },
    batch: async statements => { inserts += statements.length; return []; }
  };
  return { env: { DB }, adminKey, getInsertCount: () => inserts };
}

test("authorized candidate submission stores evidence only and never creates contacts", async () => {
  const state = authorizedEnv();
  const candidate = {
    businessName: "Example Media Studio",
    countryCode: "SG",
    websiteUrl: "https://www.example.sg/",
    sourceUrl: "https://www.startupsg.gov.sg/directory/",
    sourceType: "government_startup_directory",
    observedAt: new Date().toISOString(),
    evidenceExcerpt: "Listed as a media and technology startup in the public ecosystem directory.",
    industry: "media"
  };
  const request = new Request("https://worker.test/api/admin/prospects/candidates", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": state.adminKey },
    body: JSON.stringify({ candidates: [candidate] })
  });
  const response = await worker.fetch(request, state.env);
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.saved, 1);
  assert.equal(state.getInsertCount(), 1);
  assert.equal(payload.note.includes("No contact details are collected"), true);
});

function handoffEnv() {
  const adminKey = "test-admin-key";
  const keyHash = createHash("sha256").update(adminKey).digest("hex");
  let contactWrites = 0;
  const DB = {
    prepare(sql) {
      return {
        bind() { return this; },
        first: async () => {
          if (sql.includes("key_hash")) return { key_hash: keyHash };
          if (sql.includes("RETURNING count")) return { count: 1 };
          if (sql.includes("FROM pp_prospect_candidates")) return {
            prospect_id: "prospect-SG-test",
            business_name: "Example Media Studio",
            country_code: "SG",
            website_url: "https://example.sg/",
            website_host: "example.sg",
            source_url: "https://www.startupsg.gov.sg/directory/",
            evidence_excerpt: "Listed as a media and technology startup in the public ecosystem directory.",
            industry: "media",
            city: "Singapore",
            discovery_language_hint: "en",
            review_status: "reviewed"
          };
          return null;
        },
        run: async () => { if (sql.includes("INSERT INTO pp_outreach_contacts")) contactWrites++; return { meta: { changes: 1 } }; }
      };
    }
  };
  return { env: { DB }, adminKey, getContactWrites: () => contactWrites };
}

test("prospect handoff blocks missing explicit opt-in or jurisdiction clearance", async () => {
  const state = handoffEnv();
  const request = new Request("https://worker.test/api/admin/prospects/candidates/prospect-SG-test/handoff", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": state.adminKey },
    body: JSON.stringify({ email: "hello@example.sg", permissionEvidence: "Business opted in through signup form on 2026-12-24.", explicitOptInConfirmed: false, businessContactConfirmed: true, jurisdictionReview: "pending" })
  });
  const response = await worker.fetch(request, state.env);
  const payload = await response.json();
  assert.equal(response.status, 409);
  assert.ok(payload.blockers.includes("explicit_opt_in_required_for_prospecting_handoff"));
  assert.equal(state.getContactWrites(), 0);
});

test("opted-in reviewed prospect can be handed to email specialists without sending", async () => {
  const state = handoffEnv();
  const request = new Request("https://worker.test/api/admin/prospects/candidates/prospect-SG-test/handoff", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": state.adminKey },
    body: JSON.stringify({ email: "hello@example.sg", permissionEvidence: "Business opted in through signup form on 2026-12-24; record ref OPTIN-001.", explicitOptInConfirmed: true, preferredLanguage: "en", preferredLanguageConfirmed: true, businessContactConfirmed: true, jurisdictionReview: "cleared" })
  });
  const response = await worker.fetch(request, state.env);
  const payload = await response.json();
  assert.equal(response.status, 200, JSON.stringify(payload));
  assert.equal(payload.handoff, "ready_for_existing_email_specialists");
  assert.equal(payload.dispatch, "disabled_human_approval_required");
  assert.equal(state.getContactWrites(), 1);
});

test("prospect handoff blocks inferred or unsupported language choices", async () => {
  const state = handoffEnv();
  const request = new Request("https://worker.test/api/admin/prospects/candidates/prospect-SG-test/handoff", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": state.adminKey },
    body: JSON.stringify({ email: "hello@example.sg", permissionEvidence: "Business opted in through signup form on 2026-12-24; record ref OPTIN-002.", explicitOptInConfirmed: true, preferredLanguage: "zh", preferredLanguageConfirmed: true, businessContactConfirmed: true, jurisdictionReview: "cleared" })
  });
  const response = await worker.fetch(request, state.env);
  const payload = await response.json();
  assert.equal(response.status, 409);
  assert.ok(payload.blockers.includes("preferred_language_not_explicit_or_supported"));
  assert.equal(state.getContactWrites(), 0);
});
