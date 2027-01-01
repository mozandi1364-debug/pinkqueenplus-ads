const base = (process.env.PAGES_PREVIEW_URL || "https://pinkqueenplus-ads-global.pages.dev").replace(/\/+$/, "");
const failures = [];
const checks = {};
async function request(path, options = {}) {
  const response = await fetch(base + path, { redirect: "manual", ...options });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch {}
  return { response, text, body };
}
function check(name, ok, evidence) {
  checks[name] = evidence;
  if (!ok) failures.push(name + ": " + JSON.stringify(evidence));
}

let home;
for (let attempt = 0; attempt < 12; attempt++) {
  home = await request("/");
  const currentCsp = home.response.headers.get("content-security-policy") || "";
  const currentScript = currentCsp.split(";").map(x => x.trim()).find(x => x.startsWith("script-src")) || "";
  if (home.response.status === 200 && (currentScript.match(/'sha256-/g) || []).length >= 20) break;
  if (attempt < 11) await new Promise(resolve => setTimeout(resolve, 5000));
}
check("homepage", home.response.status === 200 && home.text.includes("PinkQueenPlus Ads"), {
  status: home.response.status, titlePresent: home.text.includes("PinkQueenPlus Ads")
});

const csp = home.response.headers.get("content-security-policy") || "";
const scriptDirective = csp.split(";").map(x => x.trim()).find(x => x.startsWith("script-src")) || "";
check("strict_csp", !!scriptDirective && !scriptDirective.includes("unsafe-inline") &&
  (scriptDirective.match(/'sha256-/g) || []).length >= 20, {
  scriptHashes: (scriptDirective.match(/'sha256-/g) || []).length,
  unsafeInline: scriptDirective.includes("unsafe-inline"),
  scriptDirective,
  contentSecurityPolicy: csp
});

const requiredHeaders = {
  nosniff: home.response.headers.get("x-content-type-options") === "nosniff",
  frameDeny: home.response.headers.get("x-frame-options") === "DENY",
  hsts: /max-age=\d+/.test(home.response.headers.get("strict-transport-security") || ""),
  referrer: home.response.headers.get("referrer-policy") === "strict-origin-when-cross-origin"
};
check("security_headers", Object.values(requiredHeaders).every(Boolean), requiredHeaders);

const health = await request("/api/health");
check("same_origin_health", health.response.status === 200 &&
  health.body?.status === "operational" && health.body?.database === "connected", {
  status: health.response.status, api: health.body?.status, database: health.body?.database
});

const statusPage = await request("/status/");
check("status_page_uses_same_origin_health", statusPage.response.status === 200 &&
  statusPage.text.includes('fetch("/api/health"') &&
  statusPage.text.includes("capabilities.json"), {
  status: statusPage.response.status,
  sameOriginHealth: statusPage.text.includes('fetch("/api/health"'),
  capabilityRegistry: statusPage.text.includes("capabilities.json")
});

const capabilityRegistry = await request("/status/capabilities.json");
check("versioned_capability_registry", capabilityRegistry.response.status === 200 &&
  capabilityRegistry.body?.schemaVersion === 1 &&
  capabilityRegistry.body?.sourceOfTruth === "status/capabilities.json" &&
  Array.isArray(capabilityRegistry.body?.capabilities), {
  status: capabilityRegistry.response.status,
  schemaVersion: capabilityRegistry.body?.schemaVersion,
  sourceOfTruth: capabilityRegistry.body?.sourceOfTruth,
  capabilityCount: capabilityRegistry.body?.capabilities?.length || 0
});

const listingShell = await request("/listing/");
check("listing_shell_is_not_indexed", listingShell.response.status === 200 &&
  /<meta name="robots" content="noindex,nofollow">/i.test(listingShell.text), {
  status: listingShell.response.status,
  noindex: /<meta name="robots" content="noindex,nofollow">/i.test(listingShell.text)
});
const invalidListing = await request("/listing/not-a-valid-id/");
check("invalid_listing_slug_not_found", invalidListing.response.status === 404, {
  status: invalidListing.response.status
});

const markets = await request("/markets/");
const germanyMarket = await request("/markets/germany/");
const marketNoindex = response => response.response.status === 200 &&
  /<meta name="robots" content="noindex,nofollow">/i.test(response.text) &&
  (response.response.headers.get("x-robots-tag") || "").toLowerCase().includes("noindex");
check("market_pages_noindex", marketNoindex(markets) && marketNoindex(germanyMarket), {
  indexStatus: markets.response.status,
  indexHeader: markets.response.headers.get("x-robots-tag"),
  germanyStatus: germanyMarket.response.status,
  germanyHeader: germanyMarket.response.headers.get("x-robots-tag")
});

const listings = await request("/api/listings");
check("same_origin_api_proxy", listings.response.status === 200 && Array.isArray(listings.body?.listings), {
  status: listings.response.status, hasListingsArray: Array.isArray(listings.body?.listings)
});

const me = await request("/api/me");
check("anonymous_session_denied", me.response.status === 401 &&
  !("token" in (me.body || {})) && !("detail" in (me.body || {})), {
  status: me.response.status, body: me.body
});

const admin = await request("/api/admin/users");
check("admin_route_protected", admin.response.status === 403, {
  status: admin.response.status, body: admin.body
});

const csrf = await request("/api/login", {
  method: "POST",
  headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
  body: JSON.stringify({ email: "nobody@example.invalid", password: "invalid" })
});
check("cross_origin_post_blocked", csrf.response.status === 403, {
  status: csrf.response.status, body: csrf.body
});

const preflight = await request("/api/login", {
  method: "OPTIONS",
  headers: { Origin: new URL(base).origin, "Access-Control-Request-Method": "POST" }
});
check("same_origin_preflight", preflight.response.status === 204, { status: preflight.response.status });

const sw = await request("/sw.js");
check("root_service_worker", sw.response.status === 200 && sw.text.includes('const BASE="/"'), {
  status: sw.response.status, rootBase: sw.text.includes('const BASE="/"'),
  cacheControl: sw.response.headers.get("cache-control")
});

const manifest = await request("/manifest.webmanifest");
const manifestBody = manifest.body;
check("root_manifest", manifest.response.status === 200 && manifestBody?.start_url === "/" && manifestBody?.scope === "/", {
  status: manifest.response.status, startUrl: manifestBody?.start_url, scope: manifestBody?.scope
});

const sitemap = await request("/sitemap.xml");
check("pages_sitemap", sitemap.response.status === 200 &&
  sitemap.text.includes("pinkqueenplus-ads-global.pages.dev") &&
  !sitemap.text.includes("mozandi1364-debug.github.io") && !sitemap.text.includes("/markets/"), {
  status: sitemap.response.status,
  pagesCanonicalPresent: sitemap.text.includes("pinkqueenplus-ads-global.pages.dev"),
  githubHostPresent: sitemap.text.includes("mozandi1364-debug.github.io"),
  marketPagesExcluded: !sitemap.text.includes("/markets/"),
  snippet: sitemap.text.slice(0, 500)
});

console.log(JSON.stringify({ preview: base, checks, failures }, null, 2));
if (failures.length) process.exitCode = 1;
