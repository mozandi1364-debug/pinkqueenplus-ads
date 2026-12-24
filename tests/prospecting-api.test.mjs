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
