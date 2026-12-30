import test from "node:test";
import assert from "node:assert/strict";
import { DISCOVERY_LIMITS, evaluateDiscoveryHostname, evaluateHtmlResponse, evaluateRedirect, evaluateRobotsPolicy, isAllowedDiscoveryUrl, normalizeDiscoveryHost, planDiscoveryBatch, canStartDiscoveryRequest } from "../outreach/discovery-policy.mjs";
test("only a short same-origin path allowlist is permitted", () => {
  assert.equal(isAllowedDiscoveryUrl("https://www.example.com/advertise/", "https://www.example.com/"), true);
  assert.equal(isAllowedDiscoveryUrl("https://www.example.com/private", "https://www.example.com/"), false);
  assert.equal(isAllowedDiscoveryUrl("https://other.example/advertise", "https://www.example.com/"), false);
  assert.equal(isAllowedDiscoveryUrl("https://www.example.com/about?session=x", "https://www.example.com/"), false);
  assert.equal(isAllowedDiscoveryUrl("javascript:alert(1)", "https://www.example.com/"), false);
  assert.equal(isAllowedDiscoveryUrl("https://www.example.com/ABOUT", "https://www.example.com/"), false);
});
test("hostname guard rejects IP literals and local or internal names", () => {
  for (const host of ["127.0.0.1", "169.254.169.254", "localhost", "printer.local", "service.internal", "router.lan", "metadata.home.arpa", "singlelabel"]) {
    assert.equal(evaluateDiscoveryHostname(host).allowed, false, host);
  }
  assert.equal(evaluateDiscoveryHostname("publisher.example").allowed, true);
});
test("URL parser rejects IP-literal and nonstandard-port targets", () => {
  assert.equal(isAllowedDiscoveryUrl("http://127.0.0.1/", "http://127.0.0.1/"), false);
  assert.equal(isAllowedDiscoveryUrl("http://[::1]/", "http://[::1]/"), false);
  // WHATWG URL canonicalizes legacy numeric IPv4 forms; all must remain blocked.
  for (const host of ["2130706433", "0177.0.0.1", "0x7f000001", "0x7f.0.0.1"]) {
    assert.equal(isAllowedDiscoveryUrl(`http://${host}/`, `http://${host}/`), false, host);
  }
  assert.equal(isAllowedDiscoveryUrl("https://publisher.example:8443/", "https://publisher.example:8443/"), false);
});
test("host normalization rejects unsafe URLs and removes www", () => {
  assert.equal(normalizeDiscoveryHost("https://WWW.Example.com/path"), "example.com");
  assert.equal(normalizeDiscoveryHost("ftp://example.com"), null);
  assert.equal(normalizeDiscoveryHost("https://user:pass@example.com"), null);
});
test("robots policy fails closed and respects crawl delay", () => {
  assert.equal(evaluateRobotsPolicy({ allowed: false }).reason, "robots_disallowed");
  assert.equal(evaluateRobotsPolicy({}).reason, "robots_policy_unknown");
  assert.equal(evaluateRobotsPolicy({ allowed: true, crawlDelaySeconds: 3 }).requiredHostCooldownMs, DISCOVERY_LIMITS.minHostCooldownMs);
  assert.equal(evaluateRobotsPolicy({ allowed: true, crawlDelaySeconds: 7_200 }).requiredHostCooldownMs, 7_200_000);
  assert.equal(evaluateRobotsPolicy({ allowed: true, crawlDelaySeconds: -1 }).allowed, false);
});
test("response policy rejects HTTP errors, non-HTML and oversized pages", () => {
  assert.equal(evaluateHtmlResponse({ status: 403, contentType: "text/html" }).reason, "http_status_not_success");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "application/pdf" }).reason, "non_html_content_type");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "text/html", observedBytes: DISCOVERY_LIMITS.maxResponseBytes + 1 }).reason, "response_too_large");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "text/html", observedBytes: 100, remainingTickBytes: 50 }).reason, "tick_byte_budget_exceeded");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "text/html", declaredBytes: 100, remainingTickBytes: 50 }).reason, "tick_byte_budget_exceeded");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "text/html", declaredBytes: 10, remainingTickBytes: Number.NaN }).reason, "invalid_remaining_tick_bytes");
  assert.equal(evaluateHtmlResponse({ status: 200, contentType: "text/html; charset=utf-8", observedBytes: 100 }).accepted, true);
});
test("redirect policy blocks cross-origin targets, loops and excess hops", () => {
  assert.equal(evaluateRedirect({ fromUrl: "https://a.example/", toUrl: "https://b.example/" }).reason, "cross_origin_redirect_blocked");
  assert.equal(evaluateRedirect({ fromUrl: "https://a.example/", toUrl: "https://a.example/about", visitedUrls: ["https://a.example/about"] }).reason, "redirect_loop_detected");
  assert.equal(evaluateRedirect({ fromUrl: "https://a.example/", toUrl: "https://a.example/private" }).reason, "redirect_path_not_allowed");
  assert.equal(evaluateRedirect({ fromUrl: "https://a.example/", toUrl: "https://a.example/about?token=x" }).reason, "redirect_path_not_allowed");
  assert.equal(evaluateRedirect({ fromUrl: "https://a.example/", toUrl: "https://a.example/about", redirectCount: DISCOVERY_LIMITS.maxRedirects }).reason, "redirect_limit_reached");
});
test("batch planner caps domains and skips duplicate or cooling hosts", () => {
  const candidates = [{ websiteUrl: "https://www.one.example/" }, { websiteUrl: "https://one.example/about" }, { websiteUrl: "https://two.example/" }, { websiteUrl: "https://three.example/" }];
  const result = planDiscoveryBatch(candidates, { now: 1000, hostCooldowns: { "two.example": 5000 }, maxDomains: 1 });
  assert.equal(result.selected.length, 1);
  assert.equal(result.selected[0].host, "one.example");
  assert.ok(result.skipped.some(item => item.reason === "duplicate_host_in_batch"));
  assert.ok(result.skipped.some(item => item.reason === "host_cooldown_active"));
  assert.ok(result.skipped.some(item => item.reason === "domain_batch_cap_reached"));
  assert.equal(planDiscoveryBatch(Array.from({ length: 30 }, (_, i) => ({ websiteUrl: `https://host${i}.example/` }))).selected.length, 25);
});
test("request gate requires robots permission and enforces global budgets", () => {
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: false }).reason, "robots_permission_required");
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, requestCount: DISCOVERY_LIMITS.maxRequestsPerTick }).reason, "request_budget_exhausted");
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, bytesRead: DISCOVERY_LIMITS.maxTotalBytesPerTick }).reason, "tick_byte_budget_exhausted");
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, elapsedMs: DISCOVERY_LIMITS.maxElapsedMs }).reason, "tick_time_budget_exhausted");
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, hostCooldownUntil: 5000, now: 1000 }).reason, "host_cooldown_active");
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, now: 1000 }).allowed, true);
  assert.equal(canStartDiscoveryRequest({ robotsAllowed: true, requestCount: Number.NaN }).reason, "invalid_request_budget_state");
});
