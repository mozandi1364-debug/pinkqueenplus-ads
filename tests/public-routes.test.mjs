import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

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

test("branded 404 page only redirects valid pretty listing paths and preserves query parameters", async () => {
  const fallback = await read("../404.html");
  assert.ok(fallback.includes("<title>Page not found | PinkQueenPlus Ads</title>"));
  assert.ok(fallback.includes("const match = location.pathname.match"));
  assert.ok(fallback.includes('query.set("slug", match[1])'));
  assert.ok(fallback.includes("location.replace(target)"));
  assert.ok(fallback.includes("if (!match) return"));
  const scriptStart = fallback.indexOf("<script>") + "<script>".length;
  const scriptEnd = fallback.indexOf("</script>", scriptStart);
  const script = scriptStart >= "<script>".length && scriptEnd > scriptStart
    ? fallback.slice(scriptStart, scriptEnd)
    : "";
  assert.ok(script, "The scoped fallback script must exist");
  const run = (pathname, search) => {
    let redirected = null;
    vm.runInNewContext(script, {
      URLSearchParams,
      location: { pathname, search, replace(value) { redirected = value; } }
    });
    return redirected;
  };
  assert.equal(
    run("/pinkqueenplus-ads/listing/ai-tools-germany/", "?utm_source=newsletter&slug=old"),
    "/pinkqueenplus-ads/listing/?utm_source=newsletter&slug=ai-tools-germany"
  );
  assert.equal(run("/pinkqueenplus-ads/not-a-listing/", "?utm_source=newsletter"), null);
});

test("public beta is transparent and demo showcase is excluded from search indexing", async () => {
  const beta = await read("../beta/index.html");
  const showcase = await read("../showcase/index.html");
  const sitemap = await read("../sitemap.xml");
  assert.match(beta, /PUBLIC BETA/);
  assert.match(beta, /not confirmed partners|Research is not partnership/);
  assert.match(beta, /public directory may currently be empty/);
  assert.match(beta, /owner or authorised representative/);
  assert.match(showcase, /<meta name="robots" content="noindex,follow">/);
  assert.doesNotMatch(sitemap, /\/showcase\//);
  assert.match(sitemap, /\/beta\//);
});

test("status page accepts the API health contract used by the Worker", async () => {
  const worker = await read("../worker.js");
  const page = await read("../status/index.html");
  assert.match(worker, /status: connected \? "operational" : "degraded"/);
  assert.match(page, /d\.status!=="operational"/);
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

test("public capability registry covers all required service features without sensitive fields", async () => {
  const registry = JSON.parse(await read("../status/capabilities.json"));
  const names = registry.capabilities.map(item => item.name);
  for (const required of ["Email verification", "Password recovery", "Multi-factor authentication (MFA)", "Authentication", "Messaging", "Listing moderation", "API availability", "Database availability"]) {
    assert.ok(names.includes(required), "Missing public capability: " + required);
  }
  assert.doesNotMatch(JSON.stringify(registry), /token|secret|password_hash|database_id|admin_key/i);
});

test("public legacy admin routes remain restricted while moderator login is noindex and MFA-gated", async () => {
  for (const path of ["../admin/outreach.html", "../admin/prospects.html", "../admin/hive.html"]) {
    const page = await read(path);
    assert.match(page, /Restricted workspace/);
    assert.doesNotMatch(page, /<script|Admin key|Moderator console|X-Admin-Key/i);
  }
  const moderator = await read("../admin/index.html");
  assert.match(moderator, /name="robots" content="noindex,nofollow"/);
  assert.match(moderator, /Moderator sign in/);
  assert.match(moderator, /action:"password"/);
  assert.match(moderator, /action:"mfa"/);
  assert.match(moderator, /api\/admin\/moderator\/session/);
  assert.doesNotMatch(moderator, /localStorage|sessionStorage|X-Admin-Key|Admin key/i);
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

test("noindex campaigns are excluded from the sitemap and market document languages match the published English content", async () => {
  const sitemap = await read("../sitemap.xml");
  assert.doesNotMatch(sitemap, /<loc>https:\/\/mozandi1364-debug\.github\.io\/pinkqueenplus-ads\/campaigns\//);
  for (const slug of ["hamburg-germany", "northern-germany", "germany", "dach", "europe", "worldwide"]) {
    const page = await read("../markets/" + slug + "/index.html");
    assert.match(page, /<html lang="en">/);
  }
  const detail = await read("../listing/index.html");
  assert.match(detail, /href="\.\.\/pricing\/">Platform<\/a>/);
  assert.ok(!detail.includes(">Pricing<"), "Listing detail must not expose a paid pricing label.");
});

test("public copy avoids marketplace pricing language and commercial placement terms", async () => {
  const home = await read("../index.html");
  const publishers = await read("../publishers/index.html");
  const publisherGuide = await read("../publisher-opportunities/index.html");
  const pricing = await read("../pricing/index.html");
  assert.match(home, /href="pricing\/">Platform<\/a>/);
  assert.ok(!home.includes(">Pricing<"), "Homepage must use the Platform label.");
  assert.doesNotMatch(publishers, /advertising terms|pricing information|placement fee|CPM/i);
  assert.doesNotMatch(publishers, /free publisher listing/i);
  assert.match(publisherGuide, /Listings are reviewed by moderators before becoming publicly visible/);
  assert.doesNotMatch(publisherGuide, /placement prices|payments through the platform|collect payments|paid placement|placement fee|CPM/i);
  assert.match(pricing, /helps advertisers discover publishers/);
  assert.doesNotMatch(pricing, /advertising positions|listing fees|paid visibility|upgrades|commissions|payments|currency|price|rate/i);
  assert.doesNotMatch(pricing, /\$0|€\s?\d|CPM proposal|package rate|negotiable quote/i);
});

test("semantic matching is optional, multilingual, transparent and disclosed", async () => {
  const page = await read("../matching/index.html");
  const privacy = await read("../privacy/index.html");
  const trust = await read("../trust/index.html");
  assert.match(page, /name="semantic" type="checkbox" checked/);
  assert.match(page, /semantic-preview/);
  assert.match(page, /automatic rules-only fallback/);
  assert.match(privacy, /EmbeddingGemma 2/);
  assert.match(privacy, /zero data retention/);
  assert.match(page, /Vectorize-backed approved-listing index and D1 tracking migration are deployed/);
  assert.match(page, /Vectorize-backed approved-listing index and D1 tracking migration are deployed/);
  assert.match(page, /Vectorize semantic \+ explainable rules/);
  assert.match(privacy, /deployed semantic path stores embeddings only for active approved publisher listings/);
  assert.match(privacy, /No approved active listings currently exist/);
  assert.match(trust, /deployed Vectorize-backed index stores embeddings only for active approved publisher listings/);
  assert.match(privacy, /Sensitive audience targeting is not supported/);
  assert.match(trust, /strict daily inference budget/);
  assert.match(trust, /falls back to the explainable rules-based score/);
});

test("advertiser navigation uses the neutral platform label", async () => {
  const page = await read("../advertisers/index.html");
  assert.ok(page.includes('href="../pricing/">Platform</a>'));
  assert.ok(page.includes('href="../matching/">Preview publisher matches</a>'));
  assert.ok(!page.includes('href="../pricing/">Pricing</a>'));
});

test("public capability registry documents optional semantic matching without internal secrets", async () => {
  const capabilities = JSON.parse(await read("../status/capabilities.json"));
  const semantic = capabilities.capabilities.find(item => item.name === "Multilingual semantic publisher matching");
  assert.ok(semantic);
  assert.match(semantic.state, /Available/);
  assert.match(semantic.note, /500 estimated-neuron daily budget/);
  assert.match(semantic.note, /rules-only fallback/);
  assert.match(semantic.note, /deployed path uses the dedicated approved-listings Vectorize namespace/);
  assert.match(semantic.note, /No approved active listings currently exist/);
  const vectorMigration = await read("../migrations/20261227_semantic_vector_index.sql");
  assert.match(vectorMigration, /CREATE TABLE IF NOT EXISTS pp_semantic_vector_index/);
  assert.match(vectorMigration, /listing_id TEXT PRIMARY KEY/);
  assert.match(vectorMigration, /vector_id TEXT NOT NULL UNIQUE/);
  assert.doesNotMatch(JSON.stringify(capabilities), /GMAIL_BRIDGE_SECRET|admin key|token=|password=/i);
});


test("remaining public informational pages contain no monetary or payment terminology", async () => {
  const paths = [
    "../index.html",
    "../about/index.html",
    "../campaign-kit/index.html",
    "../markets/europe/index.html",
    "../markets/germany/index.html",
    "../matching/index.html",
    "../messages/index.html",
    "../privacy/index.html",
    "../resources/free-advertising-for-small-business/index.html",
    "../terms/index.html",
    "../trust/index.html"
  ];
  const pages = await Promise.all(paths.map(read));
  const visible = pages.map(page => page
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
  ).join(" ");
  const metadata = pages.map(page => (page.match(/<title>[\s\S]*?<\/title>|<meta\b[^>]*>/gi) || []).join(" ")).join(" ");
  assert.doesNotMatch(visible + " " + metadata, /\b(?:price|pricing|paid placement|placement fee|fees?|commission|currency|payment|payments|wallet|escrow|withdrawal|banking|card details)\b|€|£|\$/i);
});

test("publisher submission stores only free legacy pricing metadata and never suggests paid placements", async () => {
  const worker = await read("../worker.js");
  assert.match(worker, /const pricingModel = "free";/);
  assert.doesNotMatch(worker, /const pricingModel = "negotiable";/);
  assert.match(worker, /NULL AS price_text/);
  assert.doesNotMatch(worker, /Confirm placement, creative, price and audience fit/);
  assert.match(worker, /mutually agreed free collaboration/);
});

test("D1 listing schema accepts free-only submissions and preserves existing listing columns and indexes", async () => {
  const migration = await read("../migrations/20261227_free_listing_pricing_model.sql");
  assert.match(migration, /pricing_model TEXT NOT NULL DEFAULT 'free' CHECK\(pricing_model IN \('free','fixed','cpm','package','barter','negotiable'\)\)/);
  assert.match(migration, /INSERT INTO pp_listings_new[\s\S]*SELECT[\s\S]*FROM pp_listings/);
  assert.match(migration, /price_text, status, created_at, updated_at/);
  assert.match(migration, /'free',[\s\S]*metrics_status, rejection_reason/);
  assert.match(migration, /DROP TABLE pp_listings/);
  assert.match(migration, /ALTER TABLE pp_listings_new RENAME TO pp_listings/);
  for (const index of ["pp_listings_owner", "pp_listings_status_created", "idx_pp_listings_status_category_created", "idx_pp_listings_status_country_created", "idx_pp_listings_status_format_created", "idx_pp_listings_status_language_created"]) {
    assert.ok(migration.includes("CREATE INDEX " + index), "Missing restored index: " + index);
  }
});
