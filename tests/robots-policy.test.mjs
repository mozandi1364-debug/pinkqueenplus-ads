import test from "node:test";
import assert from "node:assert/strict";
import { evaluateRobotsTxt, evaluateRobotsResponse, robotsFetchGate, ROBOTS_LIMITS } from "../outreach/robots-policy.mjs";

test("robots policy allows an explicitly permitted path", () => {
  const result = evaluateRobotsTxt("User-agent: *\nDisallow: /private\nAllow: /private/public", { path: "/private/public" });
  assert.equal(result.allowed, true);
  assert.equal(result.matchedRule.type, "allow");
});

test("robots policy denies a disallowed path and defaults to allow only after a valid policy", () => {
  assert.equal(evaluateRobotsTxt("User-agent: *\nDisallow: /admin", { path: "/admin/users" }).allowed, false);
  assert.equal(evaluateRobotsTxt("User-agent: *\nDisallow: /admin", { path: "/about" }).allowed, true);
  assert.equal(evaluateRobotsTxt("", { path: "/" }).allowed, false);
});

test("longest matching rule wins and Allow wins equal-length ties", () => {
  const policy = "User-agent: *\nDisallow: /private\nAllow: /private/open";
  assert.equal(evaluateRobotsTxt(policy, { path: "/private/open/page" }).allowed, true);
  assert.equal(evaluateRobotsTxt(policy, { path: "/private/closed" }).allowed, false);
  assert.equal(evaluateRobotsTxt("User-agent: *\nDisallow: /x\nAllow: /x", { path: "/x" }).allowed, true);
});

test("wildcard and terminal dollar rules are evaluated", () => {
  const policy = "User-agent: *\nDisallow: /*.pdf$";
  assert.equal(evaluateRobotsTxt(policy, { path: "/docs/file.pdf" }).allowed, false);
  assert.equal(evaluateRobotsTxt(policy, { path: "/docs/file.pdf?download=1" }).allowed, true);
});

test("specific user-agent group takes precedence over wildcard group", () => {
  const policy = "User-agent: *\nDisallow: /\n\nUser-agent: PinkQueenPlusAdsBot\nAllow: /public";
  assert.equal(evaluateRobotsTxt(policy, { path: "/public" }).allowed, true);
  assert.equal(evaluateRobotsTxt(policy, { path: "/secret" }).allowed, true);
});

test("crawl-delay is returned as a cooldown and malformed delay fails closed", () => {
  const result = evaluateRobotsTxt("User-agent: *\nCrawl-delay: 7200", { path: "/" });
  assert.equal(result.crawlDelaySeconds, 7200);
  assert.equal(result.requiredHostCooldownMs, 7200000);
  assert.equal(evaluateRobotsTxt("User-agent: *\nCrawl-delay: fast", { path: "/" }).allowed, false);
});

test("response gate rejects unsuccessful, redirected cross-origin, wrong MIME, and oversized responses", () => {
  assert.equal(evaluateRobotsResponse({ status: 404, body: "User-agent: *" }).allowed, false);
  assert.equal(evaluateRobotsResponse({ status: 200, redirected: true, sameOrigin: false, body: "User-agent: *" }).allowed, false);
  assert.equal(evaluateRobotsResponse({ status: 200, redirectCount: ROBOTS_LIMITS.maxRedirects, body: "User-agent: *" }).allowed, true);
  assert.equal(evaluateRobotsResponse({ status: 200, redirectCount: ROBOTS_LIMITS.maxRedirects + 1, body: "User-agent: *" }).reason, "robots_redirect_limit_exceeded");
  assert.equal(evaluateRobotsResponse({ status: 200, redirectCount: -1, body: "User-agent: *" }).allowed, false);
  assert.equal(evaluateRobotsResponse({ status: 200, contentType: "application/json", body: "{}" }).allowed, false);
  assert.equal(evaluateRobotsResponse({ status: 200, body: "x", bytes: ROBOTS_LIMITS.maxBytes + 1 }).allowed, false);
});

test("missing or malformed body never authorizes transport", () => {
  assert.equal(evaluateRobotsResponse({ status: 200, body: null }).allowed, false);
  const gate = robotsFetchGate({ status: 503, body: "User-agent: *\nAllow: /" });
  assert.equal(gate.robotsAllowed, false);
  assert.equal(gate.transportMayRun, false);
});

test("only a positive current robots decision opens the transport gate", () => {
  const good = robotsFetchGate({ status: 200, body: "User-agent: *\nAllow: /", path: "/advertise" });
  const blocked = robotsFetchGate({ status: 200, body: "User-agent: *\nDisallow: /", path: "/advertise" });
  assert.equal(good.robotsAllowed, true);
  assert.equal(good.transportMayRun, true);
  assert.equal(blocked.robotsAllowed, false);
  assert.equal(blocked.transportMayRun, false);
});
