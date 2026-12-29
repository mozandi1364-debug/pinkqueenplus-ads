import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Script } from "node:vm";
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


test("keeps internal research artifacts out of the public Pages build", async () => {
  const source = await readFile(new URL("../scripts/build-pages.mjs", import.meta.url), "utf8");
  const exclusionBlock = source.match(/const excluded = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(exclusionBlock, "Pages build root exclusion policy must exist");
  assert.match(exclusionBlock[1], /"artifacts"/, "research artifacts must never be copied into public dist output");
});

test("publisher profile coach is a local-only, noindex preparation tool", async () => {
  const page = await readFile(new URL("../publisher-coach/index.html", import.meta.url), "utf8");
  const helper = await readFile(new URL("../publisher-coach.mjs", import.meta.url), "utf8");
  const structured = await readFile(new URL("../publisher-opportunity.mjs", import.meta.url), "utf8");
  assert.match(page, /name="robots" content="noindex,nofollow"/);
  assert.match(page, /does not call a generative AI model/);
  assert.match(page, /publisher-coach\.mjs/);
  assert.doesNotMatch(page, /fetch\s*\(|localStorage|sessionStorage/);
  assert.doesNotMatch(helper, /fetch\s*\(|localStorage|sessionStorage/);
  assert.match(page, /serializeStructuredOpportunity/);
  assert.doesNotMatch(structured, /fetch\s*\(|localStorage|sessionStorage/);
});


test("publisher renewal UI script parses and uses the consent-safe reminder helper", async () => {
  const page = await readFile(new URL("../index.html", import.meta.url), "utf8");
  const script = page.match(/<script type="module" id="live-marketplace-client">([\\s\\S]*?)<\\/script>/);
  assert.ok(script, "marketplace client must remain a module script");
  const source = script[1].replace(/^import[^;]+;\\s*/, "");
  assert.doesNotThrow(() => new Script(source));
  assert.match(script[1], /availabilityRenewalReminder/);
  assert.match(script[1], /\/api\/listings\/.*\/availability/);
});
