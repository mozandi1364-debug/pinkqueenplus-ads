import test from "node:test";
import assert from "node:assert/strict";
import { runProductionChecks } from "../scripts/production-health-check.mjs";

function response(status, body = {}, contentType = "application/json") {
  return new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": contentType } });
}

test("production monitor passes when the public moderator placeholder is noindex and the auth boundary is protected", async () => {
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


test("production monitor uses the canonical Pages host and accepts either standard unauthenticated denial status", async () => {
  const seen = [];
  const fetcher = async url => {
    seen.push(url);
    if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
    if (url.endsWith("/api/admin/listings")) return response(401, { error: "unauthorized" });
    if (url.endsWith("/api/admin/publisher-discovery/report")) return response(403, { error: "forbidden" });
    if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/?_healthcheck=")) return response(200, "<!doctype html><html><body>PinkQueenPlus Ads</body></html>", "text/html; charset=utf-8");
    if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
    if (url.includes("/listing/")) return response(404);
    if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
    if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
    throw new Error("Unexpected URL " + url);
  };
  const result = await runProductionChecks(fetcher);
  assert.equal(result.ok, true);
  assert.equal(result.pages, "https://pinkqueenplus-ads-global.pages.dev");
  assert.ok(seen.some(url => url.startsWith("https://pinkqueenplus-ads-global.pages.dev/")));
  assert.equal(result.checks.find(item => item.name === "unauthenticated_admin_api_denied").actualStatus, 401);
});


test("production monitor accepts 401 and 403 for unauthenticated admin listings", async () => {
  for (const status of [401, 403]) {
    const fetcher = async url => {
      if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
      if (url.endsWith("/api/admin/listings")) return response(status, { error: "unauthorized" });
      if (url.endsWith("/api/admin/publisher-discovery/report")) return response(403, { error: "forbidden" });
      if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/?_healthcheck=")) return response(200, "<!doctype html><html><body>PinkQueenPlus Ads</body></html>", "text/html; charset=utf-8");
      if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
      if (url.includes("/listing/")) return response(404);
      if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
      if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
      throw new Error("Unexpected URL " + url);
    };
    const result = await runProductionChecks(fetcher);
    assert.equal(result.ok, true);
    assert.equal(result.checks.find(item => item.name === "unauthenticated_admin_api_denied").actualStatus, status);
  }
});


test("production monitor accepts 401 and 403 for both unauthenticated admin endpoints", async () => {
  for (const [listingsStatus, reportStatus] of [[401, 401], [401, 403], [403, 401], [403, 403]]) {
    const fetcher = async url => {
      if (url.endsWith("/api/health")) return response(200, { status: "operational", database: "connected" });
      if (url.endsWith("/api/admin/listings")) return response(listingsStatus, { error: "denied" });
      if (url.endsWith("/api/admin/publisher-discovery/report")) return response(reportStatus, { error: "denied" });
      if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/?_healthcheck=")) return response(200, "<!doctype html><html><body>PinkQueenPlus Ads</body></html>", "text/html; charset=utf-8");
      if (url.startsWith("https://pinkqueenplus-ads-global.pages.dev/admin/?")) return response(200, '<!doctype html><html><head><meta name="robots" content="noindex,nofollow"></head><body><h1>Restricted workspace</h1></body></html>', "text/html; charset=utf-8");
      if (url.includes("/listing/")) return response(404);
      if (url.includes("/sitemap.xml?")) return response(200, "<urlset></urlset>", "application/xml");
      if (url.endsWith("/status/capabilities.json")) return response(200, { capabilities: ["Authentication", "Messaging", "Moderation", "Email", "Marketplace"].map(name => ({ name })) });
      throw new Error("Unexpected URL " + url);
    };
    const result = await runProductionChecks(fetcher);
    assert.equal(result.ok, true, listingsStatus + "/" + reportStatus);
  }
});
