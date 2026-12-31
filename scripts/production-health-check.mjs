const WORKER = process.env.PINKQUEENPLUS_WORKER_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const PAGES = process.env.PINKQUEENPLUS_PAGES_URL || "https://pinkqueenplus-ads-preview.pages.dev";

export async function runProductionChecks(fetcher = fetch, { worker = WORKER, pages = PAGES } = {}) {
  const checks = [];
  async function check(name, url, expectedStatus, validate = () => true) {
    try {
      const response = await fetcher(url, { method: "GET", redirect: "manual", signal: AbortSignal.timeout(10000) });
      const bodyText = await response.text();
      let body = null;
      try { body = bodyText ? JSON.parse(bodyText) : null; } catch {}
      const expectedStatuses = Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus];
      const valid = expectedStatuses.includes(response.status) && validate({ body, bodyText, response });
      checks.push({ name, ok: valid, expectedStatus: expectedStatuses.length === 1 ? expectedStatuses[0] : expectedStatuses, actualStatus: response.status, detail: valid ? "ok" : "unexpected response" });
    } catch (error) {
      checks.push({ name, ok: false, expectedStatus: Array.isArray(expectedStatus) ? expectedStatus : [expectedStatus], actualStatus: null, detail: String(error?.message || error).slice(0, 180) });
    }
  }

  await check("worker_health_and_database", worker + "/api/health", 200,
    ({ body }) => body?.status === "operational" && body?.database === "connected");
  // Both 401 (unauthenticated) and 403 (forbidden) correctly deny an unauthenticated admin request.
  await check("unauthenticated_admin_api_denied", worker + "/api/admin/listings", [401, 403]);
  await check("unauthenticated_publisher_discovery_report_denied", worker + "/api/admin/publisher-discovery/report", [401, 403]);
  const cacheBust = "?_healthcheck=" + Date.now();
  await check("public_homepage_available", pages + "/" + cacheBust, 200,
    ({ bodyText, response }) => (response.headers.get("content-type") || "").includes("text/html") && /<html[\s>]/i.test(bodyText));
  await check("public_admin_placeholder_is_noindex", pages + "/admin/" + cacheBust, 200,
    ({ bodyText, response }) => (response.headers.get("content-type") || "").includes("text/html") && /<meta\s+name=["']robots["']\s+content=["']noindex,nofollow["']/i.test(bodyText) && /Restricted workspace/i.test(bodyText) && !/<form\b/i.test(bodyText));
  await check("malformed_listing_route_not_found", pages + "/listing/not-a-valid-id/" + cacheBust, 404);
  await check("dynamic_sitemap_available", pages + "/sitemap.xml" + cacheBust, 200,
    ({ bodyText, response }) => (response.headers.get("content-type") || "").includes("application/xml") && bodyText.includes("<urlset"));
  await check("capability_registry_available", pages + "/status/capabilities.json", 200,
    ({ body }) => Array.isArray(body?.capabilities) && body.capabilities.length >= 5);

  const result = {
    checkedAt: new Date().toISOString(),
    worker,
    pages,
    ok: checks.every(item => item.ok),
    checks
  };
  if (process.env.GITHUB_OUTPUT) {
    const fs = await import("node:fs/promises");
    await fs.appendFile(process.env.GITHUB_OUTPUT, "result=" + JSON.stringify(result) + "\n");
  }
  console.log(JSON.stringify(result, null, 2));
  return result;
}

if (import.meta.url === new URL(process.argv[1] || "", "file:").href) {
  const result = await runProductionChecks();
  if (!result.ok) process.exitCode = 1;
}
