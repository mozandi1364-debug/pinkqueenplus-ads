import test from "node:test";
import assert from "node:assert/strict";
import { fetchBoundedDiscoveryHtml } from "../outreach/bounded-fetch.mjs";

const home = "https://publisher.example/";
const html = (body = "<html>ok</html>", headers = {}) => new Response(body, {
  status: 200,
  headers: { "Content-Type": "text/html; charset=utf-8", ...headers }
});
async function withFetch(mock, callback) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try { return await callback(); }
  finally { globalThis.fetch = original; }
}

test("fails closed unless robots permission is explicitly true", async () => {
  const result = await fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: false });
  assert.equal(result.reason, "robots_permission_required");
});

test("uses only platform global fetch, manual redirects, and returns bounded HTML", async () => {
  let options;
  const result = await withFetch(async (_url, init) => { options = init; return html("<html>publisher</html>"); }, () =>
    fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(result.ok, true);
  assert.equal(result.body, "<html>publisher</html>");
  assert.equal(options.redirect, "manual");
  assert.equal(options.method, "GET");
  assert.equal(result.requests, 1);
});

test("blocks cross-origin and disallowed-path redirects before the next request", async () => {
  for (const location of ["https://other.example/advertise", "/private"]) {
    let calls = 0;
    const result = await withFetch(async () => {
      calls += 1;
      return new Response(null, { status: 302, headers: { Location: location } });
    }, () => fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true }));
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
  }
});

test("permits only a bounded same-origin redirect and re-fetches it manually", async () => {
  const seen = [];
  const result = await withFetch(async (url, init) => {
    seen.push([url, init.redirect]);
    return seen.length === 1
      ? new Response(null, { status: 302, headers: { Location: "/advertise" } })
      : html("ad info");
  }, () => fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true }));
  assert.equal(result.ok, true);
  assert.equal(result.url, "https://publisher.example/advertise");
  assert.equal(seen.length, 2);
  assert.ok(seen.every(([, mode]) => mode === "manual"));
});

test("rejects non-HTML and declared oversize responses", async () => {
  const pdf = await withFetch(async () => new Response("pdf", { status: 200, headers: { "Content-Type": "application/pdf" } }), () =>
    fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(pdf.reason, "non_html_content_type");
  const large = await withFetch(async () => html("x", { "Content-Length": String(300 * 1024) }), () =>
    fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(large.reason, "response_too_large");
});

test("enforces observed streaming byte limit even without Content-Length", async () => {
  const result = await withFetch(async () => html("x".repeat(300 * 1024)), () =>
    fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "response_too_large");
});

test("rejects an initial URL outside the approved path list", async () => {
  let calls = 0;
  const result = await withFetch(async () => { calls += 1; return html(); }, () =>
    fetchBoundedDiscoveryHtml({ url: "https://publisher.example/private", homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(result.reason, "url_not_allowed");
  assert.equal(calls, 0);
});

test("rejects a request when the tick budget is exhausted", async () => {
  const result = await fetchBoundedDiscoveryHtml({
    url: home, homepageUrl: home, robotsAllowed: true, requestCount: 175
  });
  assert.equal(result.reason, "request_budget_exhausted");
});

test("honors active host cooldown before issuing a request", async () => {
  let calls = 0;
  const result = await fetchBoundedDiscoveryHtml({
    url: home, homepageUrl: home, robotsAllowed: true,
    hostCooldownUntil: Date.now() + 60_000
  });
  assert.equal(result.reason, "host_cooldown_active");
  assert.equal(calls, 0);
});

test("rejects invalid robots crawl-delay values", async () => {
  const result = await fetchBoundedDiscoveryHtml({
    url: home, homepageUrl: home, robotsAllowed: true,
    crawlDelaySeconds: -1
  });
  assert.equal(result.reason, "invalid_robots_crawl_delay");
});

test("returns a cooldown at least as long as the robots crawl-delay", async () => {
  const result = await withFetch(async () => html("ad info"), () =>
    fetchBoundedDiscoveryHtml({
      url: home, homepageUrl: home, robotsAllowed: true,
      crawlDelaySeconds: 7_200
    })
  );
  assert.equal(result.ok, true);
  assert.equal(result.requiredHostCooldownMs, 7_200_000);
});

test("rejects unsuccessful HTTP responses", async () => {
  const result = await withFetch(async () => new Response("missing", { status: 404 }), () =>
    fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true })
  );
  assert.equal(result.ok, false);
  assert.equal(result.reason, "http_status_not_success");
});

test("detects redirect loops without following another request", async () => {
  let calls = 0;
  const result = await withFetch(async () => {
    calls += 1;
    return new Response(null, { status: 302, headers: { Location: "/" } });
  }, () => fetchBoundedDiscoveryHtml({ url: home, homepageUrl: home, robotsAllowed: true }));
  assert.equal(result.ok, false);
  assert.equal(result.reason, "redirect_loop_detected");
  assert.equal(calls, 1);
});
