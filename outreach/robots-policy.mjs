// Pure, fail-closed robots.txt policy evaluator for bounded publisher discovery.
// This module performs no network requests, scheduling, persistence, or outreach.
export const ROBOTS_LIMITS = Object.freeze({
  maxBytes: 64 * 1024,
  maxRedirects: 3,
  userAgentToken: "PinkQueenPlusAdsBot"
});

const normalizePath = value => {
  try {
    const url = new URL(value, "https://robots.invalid");
    return url.pathname + url.search;
  } catch { return "/"; }
};

function rulePatternMatches(pattern, target) {
  const terminal = pattern.endsWith("$");
  const source = terminal ? pattern.slice(0, -1) : pattern;
  const escaped = source.split("*").map(part => part.replace(/[|\\{}()[\]^$+?.]/g, "\\$&")).join(".*");
  try { return new RegExp("^" + escaped + (terminal ? "$" : "")).test(target); }
  catch { return false; }
}

function parseRobotsGroups(text) {
  const groups = [];
  let group = null;
  let sawRule = false;
  for (const rawLine of String(text).replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.split("#", 1)[0].trim();
    if (!line) continue;
    const colon = line.indexOf(":");
    if (colon < 1) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (field === "user-agent") {
      if (!group || sawRule) {
        group = { agents: [], rules: [], crawlDelays: [] };
        groups.push(group);
        sawRule = false;
      }
      if (value) group.agents.push(value.toLowerCase());
      continue;
    }
    if (!group) continue;
    if (field === "allow" || field === "disallow") {
      sawRule = true;
      // Empty Disallow means no restriction; empty Allow is ignored.
      if (value) group.rules.push({ type: field, pattern: value });
    } else if (field === "crawl-delay") {
      sawRule = true;
      const seconds = Number(value);
      if (Number.isFinite(seconds) && seconds >= 0 && seconds <= 86400) group.crawlDelays.push(seconds);
      else group.crawlDelays.push(null);
    }
  }
  return groups;
}

export function evaluateRobotsResponse({ status, contentType = "text/plain", body = "", bytes = null, redirected = false, sameOrigin = true, redirectCount = 0 } = {}) {
  if (!Number.isInteger(redirectCount) || redirectCount < 0 || redirectCount > ROBOTS_LIMITS.maxRedirects) return { allowed: false, reason: "robots_redirect_limit_exceeded" };
  if (redirected && sameOrigin !== true) return { allowed: false, reason: "robots_cross_origin_redirect_blocked" };
  if (!Number.isInteger(status) || status < 200 || status >= 300) return { allowed: false, reason: "robots_fetch_not_successful" };
  if (!/^text\/plain(?:\s*;|$)/i.test(String(contentType).trim())) return { allowed: false, reason: "robots_content_type_invalid" };
  const measured = bytes === null ? new TextEncoder().encode(String(body)).byteLength : Number(bytes);
  if (!Number.isFinite(measured) || measured < 0) return { allowed: false, reason: "robots_byte_count_invalid" };
  if (measured > ROBOTS_LIMITS.maxBytes) return { allowed: false, reason: "robots_file_too_large" };
  if (typeof body !== "string") return { allowed: false, reason: "robots_body_missing" };
  return evaluateRobotsTxt(body);
}

export function evaluateRobotsTxt(text, { userAgent = ROBOTS_LIMITS.userAgentToken, path = "/" } = {}) {
  if (typeof text !== "string") return { allowed: false, reason: "robots_body_missing" };
  if (new TextEncoder().encode(text).byteLength > ROBOTS_LIMITS.maxBytes) return { allowed: false, reason: "robots_file_too_large" };
  const token = String(userAgent || "").toLowerCase().trim();
  if (!token || !/^[a-z0-9_-]+$/.test(token)) return { allowed: false, reason: "robots_user_agent_invalid" };
  const groups = parseRobotsGroups(text);
  if (!groups.length) return { allowed: false, reason: "robots_policy_unknown" };

  const matching = groups.filter(item => item.agents.some(agent => agent === "*" || token.includes(agent)));
  if (!matching.length) return { allowed: true, reason: null, matchedAgent: "*", requiredHostCooldownMs: 60 * 60 * 1000, matchedRule: null };

  const exactSpecificity = Math.max(...matching.flatMap(item => item.agents.filter(agent => agent !== "*").map(agent => agent.length)), 0);
  const selected = matching.filter(item => item.agents.some(agent => agent !== "*" && agent.length === exactSpecificity));
  const applicable = selected.length ? selected : matching.filter(item => item.agents.includes("*"));
  const rules = applicable.flatMap(item => item.rules);
  const target = normalizePath(path);
  const matches = rules
    .filter(rule => rulePatternMatches(rule.pattern, target))
    .map(rule => ({ ...rule, specificity: rule.pattern.replace(/[*$]/g, "").length }))
    .sort((a, b) => b.specificity - a.specificity || (a.type === "allow" ? -1 : 1));
  const invalidDelay = applicable.some(item => item.crawlDelays.includes(null));
  if (invalidDelay) return { allowed: false, reason: "robots_crawl_delay_invalid" };
  const delay = Math.max(0, ...applicable.flatMap(item => item.crawlDelays));
  const allowed = !matches.length || matches[0].type === "allow";
  return {
    allowed,
    reason: allowed ? null : "robots_path_disallowed",
    matchedAgent: selected.length ? token : "*",
    matchedRule: matches[0] ? { type: matches[0].type, pattern: matches[0].pattern } : null,
    crawlDelaySeconds: delay,
    requiredHostCooldownMs: Math.max(60 * 60 * 1000, Math.ceil(delay * 1000))
  };
}

export function robotsFetchGate({ status, contentType = "text/plain", body = "", bytes = null, redirected = false, sameOrigin = true, redirectCount = 0, userAgent = ROBOTS_LIMITS.userAgentToken, path = "/" } = {}) {
  const result = evaluateRobotsResponse({ status, contentType, body, bytes, redirected, sameOrigin, redirectCount });
  if (!result.allowed) return { ...result, robotsAllowed: false, transportMayRun: false };
  const policy = evaluateRobotsTxt(body, { userAgent, path });
  return { ...policy, robotsAllowed: policy.allowed === true, transportMayRun: policy.allowed === true };
}
