import test from "node:test";
import assert from "node:assert/strict";
import { runProductionChecks } from "../scripts/production-health-check.mjs";

function response(status, body = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("production monitor passes only when health, auth boundary and public routes match expectations", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings")) return response(401, { error: "unauthorized" });
    if (url.includes("/admin/?")) return response(404);
    if (url.startsWith("https://pages.test/?_healthcheck=")) return new Response("<title>PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/advertiser-planner/")) return new Response("<title>Advertiser Brief Planner | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/publisher-coach/")) return new Response("<title>Publisher Profile Coach | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/listing/")) return new Response("<title>Advertising Listing | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/trust/")) return new Response("<h2>Published capability status</h2>", { status: 200 });
    if (url.endsWith("/status/")) return new Response("<h1>Service status</h1>", { status: 200 });
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } });
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Payments"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, true);
  assert.equal(result.checks.length, 12);
  assert.ok(result.checks.every(item => item.ok));
});

test("production monitor fails closed when database health, admin protection or critical public routes regress", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "disconnected" });
    if (url.endsWith("/api/admin/listings")) return response(200, { listings: [] });
    if (url.includes("/admin/?")) return response(404);
    if (url.startsWith("https://pages.test/?_healthcheck=")) return response(403, { error: "homepage blocked" });
    if (url.endsWith("/advertiser-planner/")) return response(404);
    if (url.endsWith("/publisher-coach/")) return response(404);
    if (url.endsWith("/listing/")) return response(404);
    if (url.endsWith("/trust/")) return response(404);
    if (url.endsWith("/status/")) return response(404);
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } });
    return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Payments"].map(name => ({ name })) });
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, false);
  assert.equal(result.checks.filter(item => !item.ok).length, 8);
});


test("production monitor also accepts 403 for an unauthenticated admin boundary", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings")) return response(403, { error: "forbidden" });
    if (url.includes("/admin/?")) return response(404);
    if (url.startsWith("https://pages.test/?_healthcheck=")) return new Response("<title>PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/advertiser-planner/")) return new Response("<title>Advertiser Brief Planner | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/publisher-coach/")) return new Response("<title>Publisher Profile Coach | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/listing/")) return new Response("<title>Advertising Listing | PinkQueenPlus Ads</title>", { status: 200 });
    if (url.endsWith("/trust/")) return new Response("<h2>Published capability status</h2>", { status: 200 });
    if (url.endsWith("/status/")) return new Response("<h1>Service status</h1>", { status: 200 });
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } });
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Payments"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, true);
});
