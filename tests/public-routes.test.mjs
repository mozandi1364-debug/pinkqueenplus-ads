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
  assert.match(page, /No secrets, tokens, private records or internal infrastructure details are exposed/);
  assert.match(page, /capabilities\.json/);
});

test("listing cards and detail pages use the same stable title-and-ID slug", async () => {
  const cards = await read("../listings/index.html");
  const detail = await read("../listing/index.html");
  assert.match(cards, /detail\.href=location\.hostname\.endsWith\("\.pages\.dev"\)\?"\.\.\/listing\/"\+slugFor\(x\)\+/);
  assert.match(detail, /pathSlug=location\.pathname\.match/);
  assert.match(detail, /requestedSlug=params\.get\("slug"\)\|\|\(location\.hostname\.endsWith\("\.pages\.dev"\)/);
  assert.match(detail, /location\.hostname\.endsWith\("\.pages\.dev"\)/);
  assert.match(detail, /requestedSlug\.split\("-"\)\.pop\(\)/);
  assert.match(cards, /String\(x\.id\|\|""\)\.toLowerCase\(\)/);
  assert.match(detail, /String\(x\.id\|\|""\)\.toLowerCase\(\)/);
  assert.match(detail, /slugFor\(x\)/);
  assert.ok(!detail.includes(">Pricing<"), "Listing detail must not expose a paid pricing label.");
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

test("public capability registry has a fresh revision, unique entries and no sensitive fields", async () => {
  const registry = JSON.parse(await read("../status/capabilities.json"));
  assert.equal(registry.revision, "2026-12-31.1");
  assert.equal(registry.reviewedAt, "2026-12-31");
  assert.ok(Array.isArray(registry.capabilities) && registry.capabilities.length >= 9);
  const names = registry.capabilities.map(item => item.name);
  assert.equal(new Set(names).size, names.length, "Capability names must be unique.");
  for (const item of registry.capabilities) {
    assert.equal(typeof item.name, "string");
    assert.ok(item.name.trim().length > 0);
    assert.equal(typeof item.state, "string");
    assert.ok(item.state.trim().length > 0);
    assert.equal(typeof item.note, "string");
    assert.ok(item.note.trim().length > 0);
  }
  for (const required of ["Email verification", "Password recovery", "Multi-factor authentication (MFA)", "Authentication", "Messaging", "Listing moderation", "API availability", "Database availability"]) {
    assert.ok(names.includes(required), "Missing public capability: " + required);
  }
  assert.doesNotMatch(JSON.stringify(registry), /token|secret|password_hash|database_id|admin_key/i);
});

test("public static admin routes contain no moderator console or credential prompt", async () => {
  for (const path of ["../admin/index.html", "../admin/outreach.html", "../admin/prospects.html", "../admin/hive.html"]) {
    const page = await read(path);
    assert.match(page, /Restricted workspace/);
    assert.doesNotMatch(page, /<script|Admin key|Moderator console|X-Admin-Key/i);
  }
});

test("public listing filters are parameterized in the Worker and indexed in D1", async () => {
  const worker = await read("../worker.js");
  const migration = await read("../migrations/20261225_listing_filter_indexes.sql");
  for (const field of ["category", "country", "language", "format", "q", "minReach"]) {
    assert.ok(worker.includes('searchParams.get("' + field + '")') || worker.includes('searchParams.get("' + field + '")'), "Missing server filter: " + field);
  }
  for (const field of ["country", "category", "language", "format"]) {
    assert.match(migration, new RegExp("status_" + field + "_created"));
  }
  assert.doesNotMatch(migration, /CREATE INDEX[^;]*(price|pricing)/i, "The free-only marketplace must not create price indexes.");
  assert.match(worker, /WHERE l\.status='active'/, "Public API must only return approved active listings.");
});

test("market pages publish factual WebPage breadcrumbs without invented offers or ratings", async () => {
  for (const slug of ["hamburg-germany", "northern-germany", "germany", "dach", "europe", "worldwide"]) {
    const page = await read("../markets/" + slug + "/index.html");
    assert.match(page, /application\/ld\+json/);
    assert.match(page, /"@type":"WebPage"/);
    assert.match(page, /"@type":"BreadcrumbList"/);
    assert.doesNotMatch(page, /"@type":"Offer"|"@type":"AggregateRating"|"price"/i);
  }
});

test("noindex campaigns and showcase are excluded from the sitemap", async () => {
  const sitemap = await read("../sitemap.xml");
  assert.doesNotMatch(sitemap, /<loc>https:\/\/mozandi1364-debug\.github\.io\/pinkqueenplus-ads\/(campaigns|showcase)\//);
  const showcase = await read("../showcase/index.html");
  assert.match(showcase, /<meta name="robots" content="noindex,nofollow">/i);
  assert.match(showcase, /<title>Private Showcase Preview \| PinkQueenPlus Ads<\/title>/);
  assert.match(showcase, /No verified showcase listings are currently published/);
});

test("public marketplace copy explains discovery without pricing promotion", async () => {
  const home = await read("../index.html");
  const publishers = await read("../publishers/index.html");
  const publisherGuide = await read("../publisher-opportunities/index.html");
  const platform = await read("../pricing/index.html");
  assert.match(home, /How it works/);
  assert.doesNotMatch(home, /free basic listings|free access/i);
  assert.doesNotMatch(publishers, /free publisher listing|pricing information|placement fee|CPM/i);
  assert.match(publisherGuide, /Create your publisher listing/);
  assert.match(platform, /Discover. Compare. Connect./);
  assert.match(platform, /For advertisers/);
  assert.match(platform, /For publishers/);
  const platformCopy = platform.replace(/https?:\/\/[^\s"\']+/g, "");
  assert.doesNotMatch(platformCopy, /pricing|\\bfees?\\b|\\bfree\\b|\\bpaid\\b|\\bpayment\\b|\\bcommission\\b|\\bcurrency\\b|\\brate\\b/i);
});

test("public non-legal surfaces contain no monetary or pricing copy", async () => {
  const paths = [
    "../index.html",
    "../listings/index.html",
    "../listing/index.html",
    "../publishers/index.html",
    "../publisher-opportunities/index.html",
    "../matching/index.html",
    "../messages/index.html",
    "../advertisers/index.html",
    "../about/index.html",
    "../trust/index.html",
    "../campaign-kit/index.html",
    "../campaigns/index.html",
    "../pricing/index.html",
    "../status/index.html"
  ];
  const pages = await Promise.all(paths.map(read));
  const visibleCopy = pages.map(source => source
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/https?:\/\/[^\s"'<>]+/g, " ")
  ).join(" ");
  assert.doesNotMatch(visibleCopy, /\b(?:free|pricing|prices?|paid|payments?|commission|currency|fees?|costs?)\b/i);
  const capabilities = JSON.stringify(JSON.parse(await read("../status/capabilities.json")));
  assert.doesNotMatch(capabilities, /\b(?:free|pricing|prices?|paid|payments?|commission|currency|fees?|costs?)\b/i);
});

test("semantic matching is optional, multilingual, transparent and accurately inventory-gated", async () => {
  const page = await read("../matching/index.html");
  const privacy = await read("../privacy/index.html");
  const trust = await read("../trust/index.html");
  const capabilities = JSON.parse(await read("../status/capabilities.json"));
  const semantic = capabilities.capabilities.find(item => item.name === "Multilingual semantic publisher matching");
  assert.ok(semantic);
  assert.match(semantic.state, /Implemented/);
  assert.match(semantic.note, /no eligible public inventory/i);
  assert.match(page, /name="semantic" type="checkbox" checked/);
  assert.match(page, /semantic-preview/);
  assert.match(page, /automatic rules-only fallback/);
  assert.match(privacy, /EmbeddingGemma 2/);
  assert.match(privacy, /zero data retention/);
  assert.match(privacy, /Sensitive audience targeting is not supported/);
  assert.match(trust, /bounded daily inference budget/);
  assert.match(trust, /falls back to the explainable rules-based score/);
});

test("advertiser navigation uses the platform overview label", async () => {
  const page = await read("../advertisers/index.html");
  assert.ok(page.includes('href="../pricing/">Platform overview</a>'));
  assert.ok(page.includes('href="../matching/">Preview publisher matches</a>'));
  assert.ok(!page.includes('href="../pricing/">Pricing</a>'));
});

test("public listing surfaces do not expose pricing fields or price styling", async () => {
  const worker = await read("../worker.js");
  const listingPage = await read("../listing/index.html");
  const homepage = await read("../index.html");
  assert.doesNotMatch(worker, /NULL AS price_text|'free' AS pricing_model/, "Public listing APIs must not return legacy price or pricing-model fields.");
  assert.doesNotMatch(listingPage, /\.price\s*\{|price_text|pricing_model/i, "Public listing detail page must not contain price styling or financial fields.");
  assert.doesNotMatch(homepage, /name=["'](?:price|priceText|price_text|pricingModel|pricing_model|currency)["']/i, "Public listing submission form must not request monetary or pricing fields.");
});

test("all CI browser and SEO checks avoid the intentionally blocked Preview Pages project", async () => {
  const paths = [
    "../.github/workflows/ci.yml",
    "../.github/workflows/playwright.yml",
    "../.github/workflows/browser-quality-smoke.yml",
    "../.github/workflows/marketing-audit.yml"
  ];
  const workflows = await Promise.all(paths.map(read));
  const combined = workflows.join("\n");
  assert.match(combined, /pinkqueenplus-ads-global\.pages\.dev/);
  assert.doesNotMatch(combined, /pinkqueenplus-ads-preview\.pages\.dev/);
});

test("Pages smoke audit checks the canonical Global hostname, not the blocked Preview hostname", async () => {
  const smoke = await read("../scripts/pages-preview-smoke.mjs");
  assert.match(smoke, /PAGES_CANONICAL_URL/);
  assert.match(smoke, /sitemap\.text\.includes\(canonicalHost\)/);
  assert.doesNotMatch(smoke, /pinkqueenplus-ads-preview\.pages\.dev/);
});
