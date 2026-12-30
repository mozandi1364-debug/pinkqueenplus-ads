import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve("dist");
const read = file => readFile(path.join(root, file), "utf8");
for (const file of [
  "index.html", "404.html", "sw.js", "manifest.webmanifest", "robots.txt", "sitemap.xml", "_worker.js", "_headers",
  "listings/index.html", "listing/index.html", "messages/index.html", "campaigns/index.html", "matching/index.html",
  "status/index.html", "status/capabilities.json",
  "markets/index.html", "markets/hamburg-germany/index.html", "markets/northern-germany/index.html",
  "markets/germany/index.html", "markets/dach/index.html", "markets/europe/index.html", "markets/worldwide/index.html",
  ".well-known/security.txt"
]) {
  assert.ok((await stat(path.join(root, file))).isFile(), "Missing Pages output file: " + file);
}

// Only the noindex moderator login workspace is public in the build output.
// Legacy operator, outreach, hive and prospect workspaces must remain excluded.
assert.ok((await stat(path.join(root, "admin", "index.html"))).isFile(), "Moderator login workspace must be present in the Pages build.");
for (const file of ["hive.html", "outreach.html", "prospects.html"]) {
  await assert.rejects(stat(path.join(root, "admin", file)), { code: "ENOENT" }, "Legacy admin tool must not be published: " + file);
}

const index = await read("index.html");
assert.ok(index.includes("https://static.cloudflareinsights.com/beacon.min.js"), "Homepage must include the Cloudflare Web Analytics beacon.");
assert.ok(index.includes("bf0a819036714138aa62b26dd74e0564"), "Homepage must include the configured Web Analytics site token.");
const worker = await read("sw.js");
const sitemap = await read("sitemap.xml");
const jsonLdStart = index.indexOf('<script type="application/ld+json">');
assert.ok(jsonLdStart >= 0, "Homepage must include structured data.");
const jsonLdBodyStart = jsonLdStart + '<script type="application/ld+json">'.length;
const jsonLdEnd = index.indexOf("</script>", jsonLdBodyStart);
assert.ok(jsonLdEnd > jsonLdBodyStart, "Homepage JSON-LD script must close.");
const structuredData = JSON.parse(index.slice(jsonLdBodyStart, jsonLdEnd));
const graph = structuredData["@graph"] || [];
const organization = graph.find(item => item["@type"] === "Organization");
const website = graph.find(item => item["@type"] === "WebSite");
const service = graph.find(item => item["@type"] === "Service");
assert.ok(organization && website && service, "Homepage must describe Organization, WebSite and Service.");
assert.equal(service.provider?.["@id"], organization["@id"], "Service must reference the real marketplace Organization.");
assert.ok(index.includes("https://pinkqueenplus-ads-preview.pages.dev"), "Pages canonical host must be preserved.");
assert.ok(sitemap.includes("https://pinkqueenplus-ads-preview.pages.dev/"), "Pages sitemap URLs must use the Pages host.");
assert.ok(!index.includes("https:/-preview.pages.dev") && !sitemap.includes("https:/-preview.pages.dev"), "Malformed canonical URLs must not be emitted.");
const pagesWorker = await read("_worker.js");
assert.ok(pagesWorker.includes("export default") && pagesWorker.includes("env.ASSETS.fetch(request)") && pagesWorker.includes('env.ASSETS.fetch(new Request(new URL("/listing/", url), request))'), "Pages advanced Worker must proxy API requests and serve static assets.");
assert.ok(pagesWorker.includes("const listingMatch = url.pathname.match"), "Pages advanced Worker must resolve readable listing slug routes.");
assert.ok(pagesWorker.includes('headers.set("Content-Security-Policy", CSP)'), "Pages Worker must apply the generated CSP to HTML responses.");
assert.ok(pagesWorker.includes("https://static.cloudflareinsights.com") && pagesWorker.includes("https://cloudflareinsights.com"), "Pages Worker CSP must allow only the Web Analytics beacon endpoints.");
const responseHeaders = await read("_headers");
assert.ok(responseHeaders.includes("Content-Security-Policy:"), "Pages output must include a CSP response header.");
assert.ok(responseHeaders.includes("frame-ancestors 'none'"), "Pages CSP must block framing.");
assert.ok(responseHeaders.includes("https://static.cloudflareinsights.com"), "Pages CSP must allow the Cloudflare Web Analytics beacon.");
assert.ok(responseHeaders.includes("https://cloudflareinsights.com"), "Pages CSP must allow Web Analytics beacon requests.");
assert.ok(responseHeaders.includes("'sha256-"), "Pages CSP must authorize inline scripts with hashes.");
const scriptDirective = responseHeaders.match(/script-src ([^;]+)/)?.[1] || "";
assert.ok(!scriptDirective.includes("unsafe-inline"), "Pages script-src must not use unsafe-inline.");
assert.ok(scriptDirective.includes("https://static.cloudflareinsights.com"), "Pages script-src must allow the Web Analytics beacon.");
assert.ok(responseHeaders.includes("Strict-Transport-Security:"), "Pages output must include HSTS.");
assert.ok(responseHeaders.includes("Cache-Control: no-cache, max-age=0, must-revalidate"), "Pages HTML must revalidate instead of serving stale admin or homepage markup.");
const manifest = JSON.parse(await read("manifest.webmanifest"));
assert.ok(index.includes('navigator.serviceWorker.register("/sw.js",{scope:"/"})'), "Pages build must register the root-scope service worker.");
assert.ok(worker.includes('const BASE="/";'), "Pages service worker must use root base path.");
assert.equal(manifest.scope, "/", "Pages manifest scope must be root.");
assert.equal(manifest.start_url, "/", "Pages manifest start_url must be root.");

async function scan(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { await scan(file); continue; }
    if (!/\\.(html|js|mjs|json|webmanifest|xml|txt|svg|css|md)$/i.test(entry.name)) continue;
    const source = await readFile(file, "utf8");
    // Google Search Console verification files are not site pages; preserve their exact payload.
    if (/^google[0-9a-f]+\\.html$/i.test(path.basename(file))) continue;
    if (file.toLowerCase().endsWith(".html")) {
      assert.ok(source.includes("https://static.cloudflareinsights.com/beacon.min.js"), "Web Analytics beacon missing from " + path.relative(root, file));
      assert.ok(source.includes("bf0a819036714138aa62b26dd74e0564"), "Web Analytics token missing from " + path.relative(root, file));
    }
    assert.ok(!source.includes("/pinkqueenplus-ads/"), "GitHub Pages base path leaked into " + path.relative(root, file));
    assert.ok(!source.includes("mozandi1364-debug.github.io"), "GitHub Pages canonical host leaked into " + path.relative(root, file));
  }
}
await scan(root);
console.log("CLOUDFLARE PAGES ROOT-PATH BUILD: PASS");

const workerModule = await import(pathToFileURL(path.join(root, "_worker.js")).href + "?listing-route-test");
const pagesWorkerRuntime = workerModule.default;
const listingHtml = await read("listing/index.html");
const notFoundHtml = await read("404.html");
const env = {
  ASSETS: {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      return new Response(pathname === "/404.html" ? notFoundHtml : pathname === "/sitemap.xml" ? sitemap : listingHtml, {
        status: 200,
        headers: { "Content-Type": "text/html; charset=utf-8" }
      });
    }
  }
};
const originalFetch = globalThis.fetch;
let listingApiMode = "success";
const testListingId = "a".repeat(32);
globalThis.fetch = async input => {
  const target = String(input);
  if (target.endsWith("/api/listings")) {
    if (listingApiMode === "offline") return new Response("upstream unavailable", { status: 502 });
    return new Response(JSON.stringify({ listings: [
      { id: testListingId, title: "Test & Listing", created_at: "2026-12-25 12:00:00" },
      { id: "not-a-valid-listing-id", title: "Must not enter sitemap", created_at: "2026-12-25" }
    ] }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  if (target.includes("/api/listings/")) {
    if (listingApiMode === "missing") return new Response(JSON.stringify({ error: "Approved listing not found." }), { status: 404 });
    if (listingApiMode === "offline") return new Response("upstream unavailable", { status: 502 });
    return new Response(JSON.stringify({ listing: {
      id: testListingId,
      title: "Test & Listing",
      description: "A verified test description for the server-rendered listing metadata.",
      country: "Germany",
      media_format: "website",
      audience_description: "English-language technology audience",
      publisher_id: "private-internal-id",
      email: "private@example.invalid"
    } }), { status: 200, headers: { "Content-Type": "application/json" } });
  }
  return originalFetch(input);
};
try {
  const valid = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/listing/test-listing-" + testListingId + "/"), env, {});
  assert.equal(valid.status, 200, "Approved listing slug must render successfully.");
  const validHtml = await valid.text();
  assert.ok(validHtml.includes("<title>Test &amp; Listing | PinkQueenPlus Ads</title>"), "Listing title must be server-rendered and escaped.");
  assert.ok(validHtml.includes('property="og:title" content="Test &amp; Listing"'), "Open Graph title must be server-rendered.");
  assert.ok(validHtml.includes("https://pinkqueenplus-ads-preview.pages.dev/listing/test-listing-" + testListingId + "/"), "Canonical URL must use the readable listing slug.");
  assert.ok(validHtml.includes('"@type":"Service"'), "Approved listing must expose factual Service structured data.");
  assert.doesNotMatch(validHtml, /private-internal-id|private@example\\.invalid|price_text|pricing_model|"@type":"Offer"/, "Server-rendered metadata must not expose private or financial fields.");
  const sitemapResponse = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/sitemap.xml"), env, {});
  assert.equal(sitemapResponse.status, 200, "Dynamic sitemap must be served successfully.");
  assert.match(sitemapResponse.headers.get("content-type") || "", /application\\/xml/i);
  const dynamicSitemap = await sitemapResponse.text();
  assert.ok(dynamicSitemap.includes("https://pinkqueenplus-ads-preview.pages.dev/listing/test-listing-" + testListingId + "/"), "Sitemap must include the readable URL for each approved listing.");
  assert.ok(dynamicSitemap.includes("<lastmod>2026-12-25</lastmod>"), "Static pages must retain verified source lastmod dates.");
  const dynamicListingStart = dynamicSitemap.indexOf("https://pinkqueenplus-ads-preview.pages.dev/listing/test-listing-" + testListingId + "/");
  const dynamicListingEnd = dynamicSitemap.indexOf("</url>", dynamicListingStart);
  const dynamicListingEntry = dynamicListingStart >= 0 && dynamicListingEnd >= 0 ? dynamicSitemap.slice(dynamicListingStart, dynamicListingEnd + 6) : "";
  assert.ok(dynamicListingEntry, "Dynamic listing URL must be a complete sitemap entry.");
  assert.ok(!dynamicListingEntry.includes("<lastmod>"), "Do not mislabel listing creation time as last modification time.");
  assert.ok(!dynamicSitemap.includes("Must not enter sitemap") && !dynamicSitemap.includes("not-a-valid-listing-id"), "Invalid listing IDs must never be published in the sitemap.");
  const invalid = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/listing/not-a-valid-id/"), env, {});
  assert.equal(invalid.status, 404, "Malformed listing slugs must return a real 404.");
  listingApiMode = "missing";
  const missing = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/listing/expired-" + testListingId + "/"), env, {});
  assert.equal(missing.status, 404, "Expired, deleted or unapproved listings must return a real 404.");
  listingApiMode = "offline";
  const unavailableSitemap = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/sitemap.xml"), env, {});
  assert.equal(unavailableSitemap.status, 503, "Sitemap must not silently serve stale listing inventory when the public API is unavailable.");
  const unavailable = await pagesWorkerRuntime.fetch(new Request("https://pinkqueenplus-ads-preview.pages.dev/listing/retry-" + testListingId + "/"), env, {});
  assert.equal(unavailable.status, 503, "API failures must not be misreported as missing listings.");
} finally {
  globalThis.fetch = originalFetch;
}
console.log("SERVER-RENDERED LISTING SEO, PRIVACY AND HTTP STATUS TESTS: PASS");
