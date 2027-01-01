import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addSitemapLastmod, gitLastmod } from "./sitemap.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(root, process.env.PAGES_OUTPUT_DIR || "dist");
const siteUrl = (process.env.PAGES_SITE_URL || "https://pinkqueenplus-ads-global.pages.dev").replace(/\/+$/, "");
const excluded = new Set([
  ".git", ".github", "node_modules", "dist", "functions", "scripts", "tests",
  "docs", "migrations", "hive", "outreach", "admin", "google-apps-script"
]);
const excludedFiles = new Set([
  "README.md", "CONTRIBUTING.md", "SECURITY.md", "package.json", "package-lock.json", "worker.js"
]);
const textExtensions = new Set([".html", ".js", ".mjs", ".json", ".webmanifest", ".xml", ".txt", ".svg", ".css", ".md"]);

await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });

async function copyTree(source, destination, relative = "") {
  for (const entry of await readdir(source, { withFileTypes: true })) {
    const rel = relative ? path.posix.join(relative, entry.name) : entry.name;
    if (!relative && excluded.has(entry.name)) continue;
    if (!relative && excludedFiles.has(entry.name)) continue;
    const from = path.join(source, entry.name);
    const to = path.join(destination, entry.name);
    if (entry.isDirectory()) {
      await mkdir(to, { recursive: true });
      await copyTree(from, to, rel);
      continue;
    }
    if (!entry.isFile()) continue;
    await mkdir(path.dirname(to), { recursive: true });
    if (textExtensions.has(path.extname(entry.name).toLowerCase())) {
      let text = await readFile(from, "utf8");
      text = text
        .replaceAll("https://pinkqueenplus-ads-preview.pages.dev", siteUrl)
        .replaceAll("https://mozandi1364-debug.github.io/pinkqueenplus-ads", siteUrl)
        .replaceAll("https://mozandi1364-debug.github.io", siteUrl)
        .replaceAll("/pinkqueenplus-ads/", "/")
        .replace('navigator.serviceWorker.register(location.hostname.endsWith(".pages.dev")?"/sw.js":"/sw.js",{scope:location.hostname.endsWith(".pages.dev")?"/":"/"})', 'navigator.serviceWorker.register("/sw.js",{scope:"/"})');
      await writeFile(to, text, "utf8");
    } else {
      await cp(from, to);
    }
  }
}

await copyTree(root, output);
// Publish only the noindex moderator login workspace; keep legacy admin tools excluded.
await mkdir(path.join(output, "admin"), { recursive: true });
await cp(path.join(root, "admin", "index.html"), path.join(output, "admin", "index.html"));
const sitemapPath = path.join(output, "sitemap.xml");
try {
  const sitemap = await readFile(sitemapPath, "utf8");
  await writeFile(sitemapPath, addSitemapLastmod(sitemap, relative => gitLastmod(root, relative)), "utf8");
} catch (error) {
  if (error?.code !== "ENOENT") throw error;
}
const functionSource = await readFile(path.join(root, "functions", "api", "[[path]].js"), "utf8");
const makePagesWorker = csp => functionSource + `
\nconst CSP = ${JSON.stringify(csp)};
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      return onRequest({ request, env, ctx });
    }
    if (url.pathname === "/sitemap.xml" && request.method === "GET") {
      const asset = await env.ASSETS.fetch(new Request(new URL("/sitemap.xml", url), request));
      if (!asset.ok) return asset;
      let xml = await asset.text();
      let apiResponse;
      try {
        apiResponse = await fetch("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/listings", {
          headers: { Accept: "application/json", "Cache-Control": "no-cache" }
        });
      } catch {
        return new Response("Sitemap temporarily unavailable.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      if (!apiResponse.ok) {
        return new Response("Sitemap temporarily unavailable.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      const payload = await apiResponse.json().catch(() => null);
      if (!Array.isArray(payload?.listings)) {
        return new Response("Sitemap temporarily unavailable.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      const escapeXml = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
      })[character]);
      const slugFor = listing => {
        const base = String(listing.title || "listing").normalize("NFKD")
          .replace(/[\u0300-\u036f]/g, "").toLowerCase()
          .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "listing";
        return base + "-" + String(listing.id || "").toLowerCase();
      };
      const entries = payload.listings
        .filter(listing => /^[a-f0-9]{32}$/i.test(String(listing.id || "")))
        .map(listing => {
          const loc = escapeXml(url.origin + "/listing/" + slugFor(listing) + "/");
          return "<url><loc>" + loc + "</loc></url>";
        }).join("");
      const closingTag = "</urlset>";
      const closingIndex = xml.toLowerCase().lastIndexOf(closingTag);
      if (closingIndex < 0) {
        return new Response("Sitemap template is invalid.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      xml = xml.slice(0, closingIndex) + entries + xml.slice(closingIndex);
      const headers = new Headers(asset.headers);
      headers.set("Content-Type", "application/xml; charset=utf-8");
      headers.set("Cache-Control", "public, max-age=300");
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(xml, { status: 200, headers });
    }
    const listingMatch = url.pathname.match(/^\\/listing\\/([a-z0-9-]{1,100})\\/?$/);
    if (listingMatch && request.method === "GET") {
      const slug = listingMatch[1];
      const listingId = slug.split("-").pop();
      const notFound = async () => {
        const page = await env.ASSETS.fetch(new Request(new URL("/404.html", url), request));
        const headers = new Headers(page.headers);
        headers.set("Content-Type", "text/html; charset=utf-8");
        headers.set("Cache-Control", "no-store");
        headers.set("Content-Security-Policy", CSP);
        return new Response(page.body, { status: 404, statusText: "Not Found", headers });
      };
      if (!/^[a-f0-9]{32}$/i.test(listingId)) return notFound();
      let apiResponse;
      try {
        apiResponse = await fetch("https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/listings/" + listingId, {
          headers: { Accept: "application/json" }
        });
      } catch {
        return new Response("Marketplace temporarily unavailable.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      if (apiResponse.status === 404) return notFound();
      if (!apiResponse.ok) {
        return new Response("Marketplace temporarily unavailable.", {
          status: 503,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store", "Retry-After": "30" }
        });
      }
      const payload = await apiResponse.json().catch(() => null);
      const listing = payload && payload.listing;
      if (!listing || String(listing.id || "").toLowerCase() !== listingId.toLowerCase()) return notFound();
      const asset = await env.ASSETS.fetch(new Request(new URL("/listing/", url), request));
      if (!asset.ok) return asset;
      let html = await asset.text();
      const canonical = url.origin + "/listing/" + slug + "/";
      const escapeAttribute = value => String(value == null ? "" : value).replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
      })[character]);
      const canonicalSlug = String(listing.title || "listing").normalize("NFKD")
        .replace(/[\\u0300-\\u036f]/g, "").toLowerCase()
        .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "listing";
      const expectedSlug = canonicalSlug + "-" + listingId.toLowerCase();
      if (slug !== expectedSlug) {
        return new Response(null, { status: 301, headers: { Location: url.origin + "/listing/" + expectedSlug + "/", "Cache-Control": "public, max-age=300" } });
      }
      const title = String(listing.title || "Advertising opportunity").slice(0, 120);
      const description = String(listing.description || "Review this approved advertising opportunity.").slice(0, 250);
      html = html.replace(/<title>[\\s\\S]*?<\\/title>/i, "<title>" + escapeAttribute(title) + " | PinkQueenPlus Ads</title>");
      html = html.replace(/<meta name="description" content="[^"]*">/i, '<meta name="description" content="' + escapeAttribute(description) + '">');
      html = html.replace(/<meta property="og:title" content="[^"]*">/i, '<meta property="og:title" content="' + escapeAttribute(title) + '">');
      html = html.replace(/<meta property="og:description" content="[^"]*">/i, '<meta property="og:description" content="' + escapeAttribute(description) + '">');
      html = html.replace(/<meta property="og:url" content="[^"]*">/i, '<meta property="og:url" content="' + escapeAttribute(canonical) + '">');
      html = html.replace(/<meta name="twitter:title" content="[^"]*">/i, '<meta name="twitter:title" content="' + escapeAttribute(title) + '">');
      html = html.replace(/<meta name="twitter:description" content="[^"]*">/i, '<meta name="twitter:description" content="' + escapeAttribute(description) + '">');
      html = html.replace(/<link rel="canonical" href="[^"]*">/i, '<link rel="canonical" href="' + escapeAttribute(canonical) + '">');
      const structured = JSON.stringify({
        "@context": "https://schema.org",
        "@type": "Service",
        "name": title,
        "description": description,
        "serviceType": listing.media_format || "Advertising opportunity",
        "areaServed": listing.country || "Worldwide",
        "audience": listing.audience_description || undefined,
        "url": canonical
      }).replace(/</g, "\\\\u003c");
      html = html.replace(/<meta name="robots" content="[^"]*">/i, '<meta name="robots" content="index,follow">');
      html = html.replace("</head>", '<script type="application/ld+json">' + structured + "</script></head>");
      const headers = new Headers(asset.headers);
      headers.set("Content-Type", "text/html; charset=utf-8");
      headers.set("Cache-Control", "no-store");
      headers.set("Content-Security-Policy", CSP);
      return new Response(html, { status: 200, statusText: "OK", headers });
    }
    const asset = await env.ASSETS.fetch(request);
    const headers = new Headers(asset.headers);
    if ((headers.get("content-type") || "").includes("text/html")) {
      headers.set("Content-Security-Policy", CSP);
    }
    return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
  }
};
`;

const htmlFiles = [];
async function collectHtml(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await collectHtml(file);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) htmlFiles.push(file);
  }
}
await collectHtml(output);
const analyticsSnippet = "<script type=\"module\" src=\"https://static.cloudflareinsights.com/beacon.min.js\" data-cf-beacon='{\"token\":\"bf0a819036714138aa62b26dd74e0564\"}'></script>";
for (const file of htmlFiles) {
  // Google Search Console verification files must remain byte-for-byte unchanged.
  if (/^google[0-9a-f]+\.html$/i.test(path.basename(file))) continue;
  let html = await readFile(file, "utf8");
  if (!html.includes("static.cloudflareinsights.com/beacon.min.js")) {
    const headEnd = html.toLowerCase().lastIndexOf("</head>");
    if (headEnd < 0) throw new Error("Cannot install Web Analytics: missing closing head in " + path.relative(output, file));
    html = html.slice(0, headEnd) + analyticsSnippet + "\n" + html.slice(headEnd);
    await writeFile(file, html, "utf8");
  }
}
const scriptHashes = new Set();
for (const file of htmlFiles) {
  const html = await readFile(file, "utf8");
  for (const match of html.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) {
    const digest = createHash("sha256").update(match[1], "utf8").digest("base64");
    scriptHashes.add("'sha256-" + digest + "'");
  }
}
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' https://static.cloudflareinsights.com " + [...scriptHashes].join(" "),
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://cloudflareinsights.com",
  "worker-src 'self'",
  "manifest-src 'self'",
  "upgrade-insecure-requests"
].join("; ");
await writeFile(path.join(output, "_worker.js"), makePagesWorker(csp), "utf8");
const headersFile = [
  "/*",
  "  Cache-Control: no-cache, max-age=0, must-revalidate",
  "  X-Content-Type-Options: nosniff",
  "  X-Frame-Options: DENY",
  "  Referrer-Policy: strict-origin-when-cross-origin",
  "  Permissions-Policy: camera=(), microphone=(), geolocation=()",
  "  Strict-Transport-Security: max-age=31536000; includeSubDomains",
  "  Content-Security-Policy: " + csp,
  "",
  "/markets/*",
  "  X-Robots-Tag: noindex, nofollow",
  "",
  "/api/*",
  "  Cache-Control: no-store",
  ""
].join("\n");
await writeFile(path.join(output, "_headers"), headersFile, "utf8");
console.log(JSON.stringify({ output: path.relative(root, output), siteUrl, inlineScriptHashes: scriptHashes.size, mode: "Cloudflare Pages root-path build with advanced Worker and CSP", status: "complete" }));
