import test from "node:test";
import assert from "node:assert/strict";
import { addSitemapLastmod } from "../scripts/sitemap.mjs";

test("adds truthful per-file lastmod values without changing canonical URLs", () => {
  const xml = '<urlset><url><loc>https://example.pages.dev/</loc></url><url><loc>https://example.pages.dev/listings/</loc></url></urlset>';
  const result = addSitemapLastmod(xml, file => file === "index.html" ? "2026-12-24" : "2026-12-23");
  assert.match(result, /<loc>https:\/\/example\.pages\.dev\/<\/loc><lastmod>2026-12-24<\/lastmod>/);
  assert.match(result, /<loc>https:\/\/example\.pages\.dev\/listings\/<\/loc><lastmod>2026-12-23<\/lastmod>/);
});

test("omits lastmod when source history is unavailable and rejects path traversal", () => {
  const xml = '<urlset><url><loc>https://example.pages.dev/unknown/</loc></url><url><loc>https://example.pages.dev/../../secret/</loc></url></urlset>';
  const result = addSitemapLastmod(xml, () => null);
  assert.equal((result.match(/<lastmod>/g) || []).length, 0);
});
