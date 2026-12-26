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
