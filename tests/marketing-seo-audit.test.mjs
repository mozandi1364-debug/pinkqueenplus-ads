import test from "node:test";
import assert from "node:assert/strict";
import { extractLocs, inspectHtml, toMarkdown } from "../scripts/marketing-seo-audit.mjs";

test("extracts absolute sitemap locations", () => {
  assert.deepEqual(extractLocs("<url><loc>https://example.com/</loc></url><url><loc>https://example.com/a</loc></url>"), ["https://example.com/", "https://example.com/a"]);
});

test("inspects SEO metadata and dynamic placeholders", () => {
  const html = '<html><head><title>PinkQueen</title><meta name="description" content="Global ads"><link rel="canonical" href="https://example.com/"></head><body><h1>Discover ads</h1><p>Loading approved listings…</p></body></html>';
  const result = inspectHtml(html, "https://example.com/");
  assert.equal(result.title, "PinkQueen");
  assert.equal(result.description, "Global ads");
  assert.equal(result.canonical, "https://example.com/");
  assert.deepEqual(result.issues, []);
  assert.equal(result.placeholders.length, 1);
});

test("ignores loading strings that exist only inside JavaScript", () => {
  const html = '<html><head><title>PinkQueen</title><meta name="description" content="Global ads"><link rel="canonical" href="https://example.com/"></head><body><h1>Discover ads</h1><p>Approved listings are retrieved from the live marketplace.</p><script>status.textContent = "Loading approved listings…";</script></body></html>';
  const result = inspectHtml(html, "https://example.com/");
  assert.deepEqual(result.placeholders, []);
});

test("flags missing metadata and noindex", () => {
  const result = inspectHtml('<meta name="robots" content="noindex"><body></body>', "https://example.com/");
  assert.deepEqual(result.issues, ["missing_title", "missing_meta_description", "missing_canonical", "missing_h1", "noindex_directive"]);
});

test("renders a clear audit disclaimer", () => {
  const md = toMarkdown({ generated_at: "2026-12-26", sitemap_url_count: 0, sitemap_unique_url_count: 0, pages_fetched: 0, pages_failed: 0, pages_with_issues: 0, pages_with_dynamic_placeholders: 0, pages: [], robots_excerpt: "" });
  assert.match(md, /does not prove Google indexing/);
});


test("reports canonical-host 403 as blocked rather than silently auditing another host", async () => {
  const { runAudit } = await import("../scripts/marketing-seo-audit.mjs");
  const report = await runAudit(undefined, async () => { throw new Error("HTTP 403"); });
  assert.equal(report.audit_status, "blocked");
  assert.equal(report.base_url, "https://pinkqueenplus-ads-preview.pages.dev/");
  assert.match(report.blocked_reason, /403/);
  assert.match(toMarkdown(report), /Audit status: blocked/);
});


test("records a page-level Cloudflare 403 as blocked, not as a completed fetch or generic code failure", async () => {
  const { runAudit } = await import("../scripts/marketing-seo-audit.mjs");
  const root = "https://pinkqueenplus-ads-preview.pages.dev/";
  const report = await runAudit(root, async (url) => {
    if (url.endsWith("sitemap.xml")) return "<urlset><url><loc>https://pinkqueenplus-ads-preview.pages.dev/</loc></url><url><loc>https://pinkqueenplus-ads-preview.pages.dev/beta/</loc></url></urlset>";
    if (url.endsWith("robots.txt")) return "User-agent: *";
    if (url === root) throw new Error("HTTP 403");
    return '<html><head><title>Beta</title><meta name="description" content="Beta"><link rel="canonical" href="https://pinkqueenplus-ads-preview.pages.dev/beta/"></head><body><h1>Beta</h1></body></html>';
  });
  assert.equal(report.audit_status, "blocked");
  assert.equal(report.pages_blocked, 1);
  assert.equal(report.pages_failed, 0);
  assert.equal(report.pages_fetched, 1);
  assert.deepEqual(report.pages[0].issues, ["blocked"]);
  assert.match(toMarkdown(report), /blocked: 1/);
});
