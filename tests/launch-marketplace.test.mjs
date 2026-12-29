import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("demo showcase contains 200 illustrative cards and labels every card as not a real offer", async () => {
  const page = await read("../showcase/index.html");
  assert.match(page, /DEMO — NOT A REAL ADVERTISING OFFER/);
  assert.equal((page.match(/<article class="card" data-demo="true"/g) || []).length, 200);
  assert.equal((page.match(/Demo — Not a real advertising offer/g) || []).length, 200);
  assert.match(page, /not a real campaign or available placement/i);
});

test("advertiser enquiry clearly explains Telegram handoff and does not claim automatic submission", async () => {
  const page = await read("../advertise/index.html");
  assert.match(page, /accepting collaboration enquiries/i);
  assert.match(page, /t\.me\/share\/url/);
  assert.match(page, /has not sent or stored it/i);
  assert.match(page, /@mozandi64/);
});

test("platform promotion assets are identified as house ads, not customer inventory", async () => {
  const page = await read("../promote/index.html");
  assert.match(page, /OFFICIAL PLATFORM PROMOTION/);
  assert.match(page, /advertisements for PinkQueenPlus Ads itself/i);
  assert.match(page, /not customer campaigns, paid placements or evidence of publisher inventory/i);
  assert.match(page, /t\.me\/pinkqueenplus/);
  assert.match(page, /instagram\.com\/pinkqueenplus/);
});

test("public publisher API requires ownership verification before discovery", async () => {
  const worker = await read("../worker.js");
  const migration = await read("../migrations/20261228_publisher_ownership_verification.sql");
  assert.match(migration, /owner_verification_status TEXT NOT NULL DEFAULT 'pending'/);
  assert.match(worker, /owner_verification_status='verified'/);
  assert.match(worker, /ownershipEvidenceUrl/);
  assert.match(worker, /verify-owner/);
  assert.match(worker, /Owner or authorised-representative verification is required before publication/);
  assert.match(worker, /listing\.owner_verified/);
});

test("owner-confirmed directory stays empty until the human evidence workflow is complete", async () => {
  const page = await read("../verified-publishers/index.html");
  assert.match(page, /No owner-confirmed publisher opportunities are currently published/);
  assert.match(page, /human-reviewed evidence process/);
  assert.match(page, /AI-generated prospects/);
});

test("homepage links to launch pages while the noindex demo showcase stays out of the sitemap", async () => {
  const home = await read("../index.html");
  const sitemap = await read("../sitemap.xml");
  const showcase = await read("../showcase/index.html");
  for (const route of ["showcase","advertise","promote","verified-publishers","beta"]) {
    assert.match(home, new RegExp(route + "/"));
  }
  for (const route of ["advertise","promote","verified-publishers","beta"]) {
    assert.match(sitemap, new RegExp("/" + route + "/"));
  }
  assert.doesNotMatch(sitemap, /\/showcase\//);
  assert.match(showcase, /<meta name="robots" content="noindex,follow">/);
  assert.match(home, /ownershipEvidenceUrl/);
});
