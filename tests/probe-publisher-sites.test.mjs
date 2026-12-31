import test from "node:test";
import assert from "node:assert/strict";
import { parseRobots, parseCrawlDelay, robotsAllows, probePublisherDomains } from "../scripts/probe-publisher-sites.mjs";

test("robots rules honor longest match and allow override", () => {
  const rules = parseRobots("User-agent: *\nDisallow: /\nAllow: /about\nDisallow: /private");
  assert.equal(robotsAllows(rules, "/"), false);
  assert.equal(robotsAllows(rules, "/about"), true);
  assert.equal(robotsAllows(rules, "/private"), false);
});

test("invalid domains are ignored and duplicate domains collapse", async () => {
  const report = await probePublisherDomains(["example.com", "https://www.example.com", "not a domain"], { maxRequests: 1, delayMs: 0, fetchImpl: async () => new Response("User-agent: *\nDisallow: /", { status: 200, headers: { "content-type": "text/plain" } }) });
  assert.equal(report.domainsProcessed, 1);
  assert.equal(report.requestsMade, 1);
  assert.equal(report.results[0].pages[0].reason, "robots_disallow");
});

test("ad language is a review signal, not a verified publisher", async () => {
  const fetchImpl = async url => {
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\nAllow: /", { status: 200, headers: { "content-type": "text/plain" } });
    return new Response("<html><head><title>Example News</title><meta name=\"description\" content=\"Independent news magazine\"></head><body><a href=\"/advertise\">Advertise with us</a></body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };
  const report = await probePublisherDomains(["example.com"], { maxRequests: 7, delayMs: 0, fetchImpl });
  assert.equal(report.results[0].candidateAdvertisingEvidence, true);
  assert.equal(report.results[0].reviewStatus, "needs_human_review");
  assert.equal(report.results[0].pages.find(p => p.path === "/").adLinks.length, 1);
});

test("non-HTML pages are not treated as publisher evidence", async () => {
  const fetchImpl = async url => url.endsWith("/robots.txt")
    ? new Response("User-agent: *\nAllow: /", { status: 200, headers: { "content-type": "text/plain" } })
    : new Response("not html", { status: 200, headers: { "content-type": "application/json" } });
  const report = await probePublisherDomains(["example.org"], { maxRequests: 7, delayMs: 0, fetchImpl });
  assert.equal(report.results[0].candidateAdvertisingEvidence, false);
  assert.equal(report.results[0].pages[0].reason, "non_html_content_type");
});

test("per-run domain and request caps are enforced", async () => {
  let calls = 0;
  const report = await probePublisherDomains(["a.example", "b.example", "c.example"], { maxDomains: 2, maxRequests: 2, delayMs: 0, fetchImpl: async () => { calls++; return new Response("User-agent: *\nDisallow: /", { status: 200, headers: { "content-type": "text/plain" } }); } });
  assert.equal(report.domainsProcessed, 2);
  assert.equal(report.requestsMade, 2);
  assert.equal(calls, 2);
});


test("apex to www and back redirects remain within the same publisher", async () => {
  const seen = [];
  const fetchImpl = async url => {
    seen.push(url);
    if (url === "https://example.com/robots.txt") return new Response(null, { status: 302, headers: { location: "https://www.example.com/robots.txt" } });
    if (url === "https://www.example.com/robots.txt") return new Response(null, { status: 302, headers: { location: "https://example.com/robots-final.txt" } });
    if (url.endsWith("/robots-final.txt")) return new Response("User-agent: *\\nDisallow: /", { status: 200, headers: { "content-type": "text/plain" } });
    throw new Error("Unexpected request " + url);
  };
  const report = await probePublisherDomains(["example.com"], { maxRequests: 3, delayMs: 0, fetchImpl });
  assert.equal(report.requestsMade, 3);
  assert.ok(seen.includes("https://www.example.com/robots.txt"));
  assert.equal(report.results[0].robotsStatus, "fetched");
});

test("redirect to a different host is blocked", async () => {
  const fetchImpl = async url => url.endsWith("/robots.txt")
    ? new Response(null, { status: 302, headers: { location: "https://unrelated.example/robots.txt" } })
    : new Response("should not be fetched", { status: 200, headers: { "content-type": "text/html" } });
  const report = await probePublisherDomains(["example.com"], { maxRequests: 2, delayMs: 0, fetchImpl });
  assert.equal(report.requestsMade, 1);
  assert.equal(report.results[0].robotsStatus, "unavailable");
  assert.equal(report.results[0].robotsFailureReason, "cross_origin_redirect");
});


test("robots Crawl-delay is parsed for the matching user-agent", () => {
  const robots = ["User-agent: *", "Crawl-delay: 2", "Disallow: /private", "User-agent: PinkQueenPlusResearchBot", "Crawl-delay: 4.5", "Allow: /"].join("\n");
  assert.equal(parseCrawlDelay(robots), 4.5);
  assert.equal(parseCrawlDelay(["User-agent: *", "Crawl-delay: 999"].join("\n")), 0);
});

test("soft 404 pages containing advertising words do not become candidate evidence", async () => {
  const fetchImpl = async url => {
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\\nAllow: /", { status: 200, headers: { "content-type": "text/plain" } });
    return new Response("<html><head><title>404 Page Not Found</title></head><body>Advertise with us — the page you requested was not found.</body></html>", { status: 200, headers: { "content-type": "text/html" } });
  };
  const report = await probePublisherDomains(["example.net"], { maxRequests: 7, delayMs: 0, fetchImpl });
  assert.equal(report.results[0].candidateAdvertisingEvidence, false);
  assert.equal(report.results[0].pages[0].isLikelyErrorPage, true);
  assert.equal(report.results[0].pages[0].adLinks.length, 0);
});

test("publisher evidence includes canonical URL, site identity, sector hints and a bounded excerpt", async () => {
  const fetchImpl = async url => {
    if (url.endsWith("/robots.txt")) return new Response("User-agent: *\\nAllow: /", { status: 200, headers: { "content-type": "text/plain" } });
    return new Response('<html><head><title>Northstar Technology News</title><meta property="og:site_name" content="Northstar Media"><meta name="description" content="Technology and business reporting"><link rel="canonical" href="https://www.example.com/advertising/?campaign=abc"></head><body><p>Our advertising and sponsorship opportunities are available to relevant partners worldwide.</p></body></html>', { status: 200, headers: { "content-type": "text/html" } });
  };
  const report = await probePublisherDomains(["example.com"], { maxRequests: 7, delayMs: 0, fetchImpl });
  const home = report.results[0].pages.find(page => page.path === "/");
  assert.equal(home.siteName, "Northstar Media");
  assert.equal(home.canonicalUrl, "https://www.example.com/advertising");
  assert.ok(home.sectorHints.includes("technology"));
  assert.match(home.evidenceExcerpt, /advertising and sponsorship/i);
  assert.ok(home.evidenceExcerpt.length <= 240);
});

test("redirect loops stop after the bounded redirect hop limit", async () => {
  let calls = 0;
  const fetchImpl = async url => {
    calls++;
    return new Response(null, { status: 302, headers: { location: url } });
  };
  const report = await probePublisherDomains(["loop.example"], { maxRequests: 20, delayMs: 0, fetchImpl });
  assert.equal(calls, 4);
  assert.equal(report.requestsMade, 4);
  assert.equal(report.results[0].robotsFailureReason, "too_many_redirects");
});

test("fetch timeouts are classified and do not trigger page requests", async () => {
  const fetchImpl = async () => {
    const error = new Error("The operation timed out");
    error.name = "TimeoutError";
    throw error;
  };
  const report = await probePublisherDomains(["timeout.example"], { maxRequests: 7, delayMs: 0, fetchImpl });
  assert.equal(report.requestsMade, 1);
  assert.equal(report.results[0].robotsFailureReason, "timeout");
  assert.equal(report.results[0].robotsNetworkDiagnostic.name, "TimeoutError");
});

test("oversized response bodies are cancelled and excluded from evidence", async () => {
  let cancelled = false;
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(16));
      controller.enqueue(new Uint8Array(16));
    },
    cancel() { cancelled = true; }
  });
  const fetchImpl = async url => url.endsWith("/robots.txt")
    ? new Response("User-agent: *\nAllow: /", { status: 200, headers: { "content-type": "text/plain" } })
    : new Response(body, { status: 200, headers: { "content-type": "text/html" } });
  const report = await probePublisherDomains(["large.example"], { maxRequests: 7, maxBytes: 20, delayMs: 0, fetchImpl });
  assert.equal(cancelled, true);
  assert.equal(report.results[0].candidateAdvertisingEvidence, false);
  assert.equal(report.results[0].pages[0].reason, "response_too_large");
});
