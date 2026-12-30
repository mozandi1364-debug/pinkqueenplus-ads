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
      const statusMatches = Array.isArray(expectedStatus) ? expectedStatus.includes(response.status) : response.status === expectedStatus;
      const valid = statusMatches && validate({ body, bodyText, response });
      checks.push({ name, ok: valid, expectedStatus, actualStatus: response.status, detail: valid ? "ok" : "unexpected response" });
    } catch (error) {
      checks.push({ name, ok: false, expectedStatus, actualStatus: null, detail: String(error?.message || error).slice(0, 180) });
    }
  }

  await check("worker_health_and_database", worker + "/api/health", 200,
    ({ body }) => body?.status === "operational" && body?.database === "connected");
  await check("unauthenticated_admin_api_denied", worker + "/api/admin/listings", [401, 403]);
  const cacheBust = "?_healthcheck=" + Date.now();
  await check("public_admin_route_not_found", pages + "/admin/" + cacheBust, 404);
  await check("public_homepage_available", pages + "/" + cacheBust, 200,
    ({ bodyText }) => /<title>[^<]*PinkQueenPlus Ads/i.test(bodyText));
  await check("advertiser_brief_planner_available", pages + "/advertiser-planner/", 200,
    ({ bodyText }) => bodyText.includes("Advertiser Brief Planner | PinkQueenPlus Ads"));
  await check("publisher_profile_coach_available", pages + "/publisher-coach/", 200,
    ({ bodyText }) => bodyText.includes("Publisher Profile Coach | PinkQueenPlus Ads"));
  await check("public_listing_directory_available", pages + "/listing/", 200,
    ({ bodyText }) => bodyText.includes("Advertising Listing | PinkQueenPlus Ads"));
  await check("trust_page_available", pages + "/trust/", 200,
    ({ bodyText }) => bodyText.includes("Published capability status"));
  await check("status_page_available", pages + "/status/", 200,
    ({ bodyText }) => bodyText.includes("Service status"));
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
