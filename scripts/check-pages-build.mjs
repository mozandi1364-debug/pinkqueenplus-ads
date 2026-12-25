import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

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

await assert.rejects(stat(path.join(root, "admin")), { code: "ENOENT" }, "Admin workspaces must not be published in the public Pages build.");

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
assert.ok(pagesWorker.includes("export default") && pagesWorker.includes("env.ASSETS.fetch(assetRequest)"), "Pages advanced Worker must proxy API requests and serve static assets.");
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
    if (!/\.(html|js|mjs|json|webmanifest|xml|txt|svg|css|md)$/i.test(entry.name)) continue;
    const source = await readFile(file, "utf8");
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
