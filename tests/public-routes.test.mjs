import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("public API health endpoint checks the D1 connection without exposing records", async () => {
  const worker = (await read("../worker.js"));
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
  assert.match(cards, /detail\.href="\.\.\/listing\/"\+slugFor\(x\)\+"\/";/);
  assert.match(detail, /requestedSlug/);
  assert.match(detail, /find\(x=>slugFor\(x\)===requestedSlug\)/);
  assert.match(detail, /slugFor\(x\)/);
});

test("static-host 404 fallback forwards listing slugs to the detail resolver", async () => {
  const fallback = await read("../404.html");
  assert.match(fallback, /const marker="\/listing\/"\,path=location\.pathname/);
  assert.match(fallback, /\?slug=/);
});

test("status page is discoverable from the homepage and sitemap", async () => {
  const home = await read("../index.html");
  const sitemap = await read("../sitemap.xml");
  assert.match(home, /href="status\/">Status<\/a>/);
  assert.match(sitemap, /\/status\//);
});
