import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";

export function extractLocs(xml) {
  return [...xml.matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => m[1].trim()).filter(Boolean);
}

function metaContent(html, name) {
  const patterns = [
    new RegExp("<meta[^>]+name=[\"']" + name + "[\"'][^>]+content=[\"']([^\"']*)[\"'][^>]*>", "i"),
    new RegExp("<meta[^>]+content=[\"']([^\"']*)[\"'][^>]+name=[\"']" + name + "[\"'][^>]*>", "i"),
  ];
  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) return match[1].trim();
  }
  return "";
}

export function inspectHtml(html, url) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  const description = metaContent(html, "description");
  const canonical = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i)?.[1]
    ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]+rel=["']canonical["']/i)?.[1]
    ?? "";
  const h1 = (html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] ?? "").replace(/<[^>]+>/g, "").trim();
  const robots = metaContent(html, "robots");
  // Inspect only server-delivered visible markup. Dynamic strings inside scripts are
  // implementation details, not content a crawler sees before JavaScript executes.
  const visibleHtml = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ");
  const placeholders = ["Loading approved listings", "Loading capability registry", "Checking..."]
    .filter((phrase) => visibleHtml.toLowerCase().includes(phrase.toLowerCase()));
  return {
    url, title, description, canonical, h1, robots, placeholders,
    issues: [
      ...(!title ? ["missing_title"] : []),
      ...(!description ? ["missing_meta_description"] : []),
      ...(!canonical ? ["missing_canonical"] : []),
      ...(!h1 ? ["missing_h1"] : []),
      ...(robots.toLowerCase().includes("noindex") ? ["noindex_directive"] : []),
    ],
  };
}

async function get(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "PinkQueenPlusAds-ReadOnly-MarketingAudit/1.0" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.text();
}

export async function runAudit(baseUrl = "https://pinkqueenplus-ads-preview.pages.dev/", fetchText = get) {
  const root = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const [sitemapResult, robotsResult] = await Promise.allSettled([
    fetchText(new URL("sitemap.xml", root).href),
    fetchText(new URL("robots.txt", root).href),
  ]);
  if (sitemapResult.status !== "fulfilled") {
    const reason = sitemapResult.reason?.message ?? "Unknown sitemap fetch error";
    if (/HTTP 403/.test(reason)) {
      return {
        generated_at: new Date().toISOString(), audit_status: "blocked", blocked_reason: reason,
        base_url: root, sitemap_url_count: 0, sitemap_unique_url_count: 0,
        robots_fetch_ok: false, pages_fetched: 0, pages_failed: 0,
        pages_with_issues: 0, pages_with_dynamic_placeholders: 0, pages: [],
        robots_excerpt: `Not fetched because the canonical host returned ${reason}.`,
      };
    }
    throw new Error(`Sitemap fetch failed: ${reason}`);
  }
  const urls = extractLocs(sitemapResult.value);
  const pages = await Promise.all(urls.map(async (url) => {
    try { return inspectHtml(await fetchText(url), url); }
    catch (error) {
      if (/HTTP 403/.test(error.message ?? "")) {
        return { url, blocked: true, block_reason: error.message, issues: ["blocked"], placeholders: [] };
      }
      return { url, fetch_error: error.message, issues: ["fetch_error"], placeholders: [] };
    }
  }));
  const robots = robotsResult.status === "fulfilled" ? robotsResult.value : `FETCH ERROR: ${robotsResult.reason.message}`;
  return {
    generated_at: new Date().toISOString(),
    audit_status: pages.some((p) => p.blocked) ? "blocked" : "completed",
    base_url: root,
    sitemap_url_count: urls.length,
    sitemap_unique_url_count: new Set(urls).size,
    robots_fetch_ok: robotsResult.status === "fulfilled",
    pages_fetched: pages.filter((p) => !p.fetch_error && !p.blocked).length,
    pages_failed: pages.filter((p) => p.fetch_error).length,
    pages_blocked: pages.filter((p) => p.blocked).length,
    pages_with_issues: pages.filter((p) => p.issues?.length).length,
    pages_with_dynamic_placeholders: pages.filter((p) => p.placeholders?.length).length,
    pages,
    robots_excerpt: robots.slice(0, 4000),
  };
}

export function toMarkdown(report) {
  const lines = [
    "# PinkQueenPlus Ads — Read-only SEO and discoverability audit",
    "",
    `Generated: ${report.generated_at}`,
    `Audit status: ${report.audit_status ?? "completed"}`,
    ...(report.blocked_reason ? [`Blocked reason: ${report.blocked_reason}`] : []),
    `Sitemap URLs: ${report.sitemap_url_count} (unique: ${report.sitemap_unique_url_count})`,
    `Fetched: ${report.pages_fetched}; failed: ${report.pages_failed}; blocked: ${report.pages_blocked ?? 0}`,
    `Pages with metadata issues: ${report.pages_with_issues}`,
    `Pages with dynamic loading placeholders: ${report.pages_with_dynamic_placeholders}`,
    "",
    "> Read-only technical audit. It does not prove Google indexing, rankings, traffic, conversions, or publisher inventory.",
    "",
    "| Page | Title | Description | Canonical | Issues | Dynamic placeholders |",
    "|---|---|---|---|---|---|",
    ...report.pages.map((p) => `| ${p.url} | ${p.title ? "yes" : "no"} | ${p.description ? "yes" : "no"} | ${p.canonical ? "yes" : "no"} | ${(p.issues ?? []).join(", ") || "—"} | ${(p.placeholders ?? []).join(", ") || "—"} |`),
    "",
    "## Robots.txt",
    "",
    "```text",
    report.robots_excerpt,
    "```",
    "",
  ];
  return lines.join("\n");
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(new URL(import.meta.url).pathname)) {
  const output = resolve(process.env.AUDIT_OUTPUT ?? "artifacts/marketing-seo-audit.md");
  const jsonOutput = output.replace(/\.md$/i, ".json");
  const report = await runAudit(process.env.SITE_URL);
  await mkdir(dirname(output), { recursive: true });
  await Promise.all([
    writeFile(output, toMarkdown(report)),
    writeFile(jsonOutput, JSON.stringify(report, null, 2) + "\n"),
  ]);
  console.log(JSON.stringify({ output, jsonOutput, sitemap_urls: report.sitemap_url_count, fetched: report.pages_fetched, failed: report.pages_failed, metadata_issues: report.pages_with_issues, dynamic_placeholders: report.pages_with_dynamic_placeholders }));
  if (report.pages_failed > 0 || report.audit_status === "error") process.exitCode = 1;
}
