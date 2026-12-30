import test from "node:test";
import assert from "node:assert/strict";
import { runProductionChecks } from "../scripts/production-health-check.mjs";

function response(status, body = {}) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("production monitor passes only when health, auth boundary and public routes match expectations", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings")) return response(403, { error: "forbidden" });
    if (url.includes("/admin/?")) return response(404);
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } });
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Payments"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, true);
  assert.equal(result.checks.length, 6);
  assert.ok(result.checks.every(item => item.ok));
});

test("production monitor fails closed when database health or admin protection regresses", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "disconnected" });
    if (url.endsWith("/api/admin/listings")) return response(200, { listings: [] });
    if (url.includes("/admin/?")) return response(404);
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return new Response("<urlset></urlset>", { status: 200, headers: { "content-type": "application/xml" } });
    return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Payments"].map(name => ({ name })) });
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, false);
  assert.equal(result.checks.filter(item => !item.ok).length, 2);
});
