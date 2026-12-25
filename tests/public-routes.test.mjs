import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("public API health endpoint checks the D1 connection without exposing records", async () => {
  const worker = await read("../worker.js");
  assert.match(worker, /path === "\/api\/health"/);
  assert.match(worker, /SELECT 1 AS ok/);
  assert.match(worker, /database: connected \? "connected" : "unavailable"/);
});

test("public status page reads the live API and approved listing count", async () => {
  const page = await read("../status/index.html");
  assert.match(page, /fetch\(API\+"\/api\/health"/);
  assert.match(page, /fetch\(API\+"\/api\/listings"/);
  assert.match(page, /does not expose private account or campaign data/);
});

test("listing cards and detail pages use the same stable title-and-ID slug", async () => {
  const cards = await read("../listings/index.html");
  const detail = await read("../listing/index.html");
  assert.match(cards, /detail\.href="\.\.\/listing\/\?slug="\+encodeURIComponent\(slugFor\(x\)\);/);
  assert.match(detail, /requestedSlug/);
  assert.match(detail, /find\(x=>slugFor\(x\)===requestedSlug\)/);
  assert.match(detail, /slugFor\(x\)/);
});

test("branded 404 page remains script-free for static-host security", async () => {
  const fallback = await read("../404.html");
  assert.match(fallback, /<title>Page not found \| PinkQueenPlus Ads<\/title>/);
  assert.doesNotMatch(fallback, /<script/i);
});

test("status page is discoverable from the homepage and sitemap", async () => {
  const home = await read("../index.html");
  const sitemap = await read("../sitemap.xml");
  assert.match(home, /href="status\/">Status<\/a>/);
  assert.match(sitemap, /\/status\//);
});

test("six dedicated market pages have canonical metadata and sitemap entries", async () => {
  const sitemap = await read("../sitemap.xml");
  const markets = await read("../markets/index.html");
  for (const slug of ["hamburg-germany", "northern-germany", "germany", "dach", "europe", "worldwide"]) {
    const page = await read("../markets/" + slug + "/index.html");
    assert.match(page, /<link rel="canonical"/);
    assert.match(page, /<meta property="og:url"/);
    assert.match(sitemap, new RegExp("/markets/" + slug + "/"));
    assert.match(markets, new RegExp('href="' + slug + '/"'));
  }
});
