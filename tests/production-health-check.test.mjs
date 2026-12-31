import test from "node:test";
import assert from "node:assert/strict";
import { runProductionChecks } from "../scripts/production-health-check.mjs";

function response(status, body = {}, contentType = "application/json") {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": contentType } });
}

test("production monitor accepts 401 or 403 as a denied unauthenticated admin request", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings")) return response(401, { error: "unauthorized" });
    if (url.endsWith("/api/admin/publisher-discovery/report")) return response(403, { error: "forbidden" });
    if (url.startsWith("https://pages.test/?_healthcheck=")) return response(200, "<!doctype html><html><body>PinkQueenPlus Ads</body></html>", "text/html; charset=utf-8");
    if (url.includes("/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, true);
  assert.equal(result.checks.length, 8);
  assert.ok(result.checks.every(item => item.ok));
});

test("production monitor fails closed when database health or admin protection regresses", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "disconnected" });
    if (url.endsWith("/api/admin/listings")) return response(200, { listings: [] });
    if (url.endsWith("/api/admin/publisher-discovery/report")) return response(403, { error: "forbidden" });
    if (url.startsWith("https://pages.test/?_healthcheck=")) return response(200, "<html>home</html>", "text/html");
    if (url.includes("/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, false);
  assert.equal(result.checks.filter(item => !item.ok).length, 2);
});

test("production monitor treats a root-only 403 as an outage even when subroutes pass", async () => {
  const fetcher = async url => {
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings") || url.endsWith("/api/admin/publisher-discovery/report")) return response(403, { error: "forbidden" });
    if (url.startsWith("https://pages.test/?_healthcheck=")) return response(403, "Cloudflare access denied", "text/html");
    if (url.includes("/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher, { worker: "https://worker.test", pages: "https://pages.test" });
  assert.equal(result.ok, false);
  assert.equal(result.checks.find(item => item.name === "public_homepage_available").actualStatus, 403);
  assert.equal(result.checks.filter(item => !item.ok).length, 1);
});
