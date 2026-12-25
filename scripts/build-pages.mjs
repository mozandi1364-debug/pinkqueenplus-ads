import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addSitemapLastmod, gitLastmod } from "./sitemap.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.resolve(root, process.env.PAGES_OUTPUT_DIR || "dist");
const siteUrl = (process.env.PAGES_SITE_URL || "https://pinkqueenplus-ads-preview.pages.dev").replace(/\/+$/, "");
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
    let assetRequest = request;
    const listingMatch = url.pathname.match(/^\\/listing\\/([a-z0-9-]{1,100})\\/?$/);
    if (listingMatch && request.method === "GET") {
      const target = new URL("/listing/", url);
      target.searchParams.set("slug", listingMatch[1]);
      assetRequest = new Request(target, request);
    }
    const asset = await env.ASSETS.fetch(assetRequest);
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
  "/api/*",
  "  Cache-Control: no-store",
  ""
].join("\n");
await writeFile(path.join(output, "_headers"), headersFile, "utf8");
console.log(JSON.stringify({ output: path.relative(root, output), siteUrl, inlineScriptHashes: scriptHashes.size, mode: "Cloudflare Pages root-path build with advanced Worker and CSP", status: "complete" }));
