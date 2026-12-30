// Pure policy helpers for a future bounded publisher-discovery pilot.
// No network, persistence, scheduling, or contact actions are performed here.
export const DISCOVERY_LIMITS = Object.freeze({
  maxDomainsPerTick: 25,
  maxRequestsPerTick: 175,
  maxResponseBytes: 256 * 1024,
  maxTotalBytesPerTick: 5 * 1024 * 1024,
  maxElapsedMs: 90_000,
  timeoutMs: 8_000,
  maxRedirects: 5,
  minHostCooldownMs: 60 * 60 * 1000
});
export const DISCOVERY_PATHS = Object.freeze(["/", "/advertise", "/advertising", "/media-kit", "/mediakit", "/about", "/contact"]);
export function evaluateDiscoveryHostname(hostname) {
  const value = String(hostname ?? "").toLowerCase().replace(/\\.$/, "");
  if (!value || value.includes(":") || /^\\d{1,3}(?:\\.\\d{1,3}){3}$/.test(value)) {
    return { allowed: false, reason: "ip_literal_or_invalid_hostname" };
  }
  if (!value.includes(".") || value === "localhost" || /\\.(?:localhost|local|internal|lan|home\\.arpa)$/.test(value)) {
    return { allowed: false, reason: "local_or_single_label_hostname" };
  }
  if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(value) || value.split(".").some(label => !label || label.length > 63 || label.startsWith("-") || label.endsWith("-"))) {
    return { allowed: false, reason: "invalid_hostname" };
  }
  return { allowed: true, reason: null, hostname: value };
}
const parseHttpUrl = value => {
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) return null;
    if (url.port || !evaluateDiscoveryHostname(url.hostname).allowed) return null;
    url.hash = "";
    return url;
  } catch { return null; }
};
const normalizedPath = path => path === "/" ? "/" : path.replace(/\/+$/, "");
export function normalizeDiscoveryHost(value) {
  const url = parseHttpUrl(value);
  return url ? url.hostname.toLowerCase().replace(/^www\./, "") : null;
}
export function isAllowedDiscoveryUrl(candidateUrl, homepageUrl) {
  const candidate = parseHttpUrl(candidateUrl), homepage = parseHttpUrl(homepageUrl);
  return Boolean(candidate && homepage && candidate.origin === homepage.origin && !candidate.search && DISCOVERY_PATHS.includes(normalizedPath(candidate.pathname)));
}
export function evaluateRobotsPolicy({ allowed, crawlDelaySeconds = 0 } = {}) {
  if (allowed !== true) return { allowed: false, reason: allowed === false ? "robots_disallowed" : "robots_policy_unknown" };
  const delay = Number(crawlDelaySeconds);
  if (!Number.isFinite(delay) || delay < 0) return { allowed: false, reason: "invalid_robots_crawl_delay" };
  return { allowed: true, reason: null, requiredHostCooldownMs: Math.max(DISCOVERY_LIMITS.minHostCooldownMs, Math.ceil(delay * 1000)) };
}
export function evaluateHtmlResponse({ status, contentType = "", declaredBytes = null, observedBytes = null, remainingTickBytes = DISCOVERY_LIMITS.maxTotalBytesPerTick } = {}) {
  if (!Number.isInteger(status) || status < 200 || status >= 300) return { accepted: false, reason: "http_status_not_success" };
  const mime = String(contentType).split(";")[0].trim().toLowerCase();
  if (mime !== "text/html" && mime !== "application/xhtml+xml") return { accepted: false, reason: "non_html_content_type" };
  for (const [name, value] of [["declared", declaredBytes], ["observed", observedBytes]]) {
    if (value !== null && (!Number.isFinite(value) || value < 0)) return { accepted: false, reason: `invalid_${name}_byte_count` };
    if (value !== null && value > DISCOVERY_LIMITS.maxResponseBytes) return { accepted: false, reason: "response_too_large" };
  }
  if (!Number.isFinite(remainingTickBytes) || remainingTickBytes < 0) return { accepted: false, reason: "invalid_remaining_tick_bytes" };
  if ((observedBytes ?? declaredBytes ?? 0) > remainingTickBytes) return { accepted: false, reason: "tick_byte_budget_exceeded" };
  return { accepted: true, reason: null, acceptedBytes: observedBytes ?? declaredBytes ?? 0 };
}
export function evaluateRedirect({ fromUrl, toUrl, visitedUrls = [], redirectCount = 0 } = {}) {
  const from = parseHttpUrl(fromUrl), to = parseHttpUrl(toUrl);
  if (!from || !to) return { allowed: false, reason: "invalid_redirect_url" };
  if (from.origin !== to.origin) return { allowed: false, reason: "cross_origin_redirect_blocked" };
  if (!Number.isInteger(redirectCount) || redirectCount < 0 || redirectCount >= DISCOVERY_LIMITS.maxRedirects) return { allowed: false, reason: "redirect_limit_reached" };
  if (to.search || !DISCOVERY_PATHS.includes(normalizedPath(to.pathname))) return { allowed: false, reason: "redirect_path_not_allowed" };
  const target = to.href, visited = new Set(visitedUrls.map(value => parseHttpUrl(value)?.href).filter(Boolean));
  if (visited.has(target) || target === from.href) return { allowed: false, reason: "redirect_loop_detected" };
  return { allowed: true, reason: null, url: target };
}
export function planDiscoveryBatch(candidates = [], { now = Date.now(), hostCooldowns = {}, maxDomains = DISCOVERY_LIMITS.maxDomainsPerTick } = {}) {
  const cap = Math.max(0, Math.min(DISCOVERY_LIMITS.maxDomainsPerTick, Math.floor(Number(maxDomains) || 0)));
  const selected = [], skipped = [], seen = new Set();
  for (const candidate of candidates) {
    const url = parseHttpUrl(candidate?.websiteUrl ?? candidate?.website_url ?? "");
    if (!url) { skipped.push({ candidate, reason: "invalid_website_url" }); continue; }
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    if (seen.has(host)) { skipped.push({ candidate, reason: "duplicate_host_in_batch" }); continue; }
    seen.add(host);
    const cooldownUntil = Number(hostCooldowns[host] ?? 0);
    if (Number.isFinite(cooldownUntil) && cooldownUntil > now) { skipped.push({ candidate, reason: "host_cooldown_active" }); continue; }
    if (selected.length >= cap) { skipped.push({ candidate, reason: "domain_batch_cap_reached" }); continue; }
    selected.push({ candidate, host, homepageUrl: url.href });
  }
  return { selected, skipped, limit: cap };
}
export function canStartDiscoveryRequest({ requestCount = 0, bytesRead = 0, elapsedMs = 0, hostCooldownUntil = 0, now = Date.now(), robotsAllowed } = {}) {
  if (robotsAllowed !== true) return { allowed: false, reason: "robots_permission_required" };
  if (![requestCount, bytesRead, elapsedMs, hostCooldownUntil, now].every(Number.isFinite) || requestCount < 0 || bytesRead < 0 || elapsedMs < 0) return { allowed: false, reason: "invalid_request_budget_state" };
  if (requestCount >= DISCOVERY_LIMITS.maxRequestsPerTick) return { allowed: false, reason: "request_budget_exhausted" };
  if (bytesRead >= DISCOVERY_LIMITS.maxTotalBytesPerTick) return { allowed: false, reason: "tick_byte_budget_exhausted" };
  if (elapsedMs >= DISCOVERY_LIMITS.maxElapsedMs) return { allowed: false, reason: "tick_time_budget_exhausted" };
  if (Number(hostCooldownUntil) > now) return { allowed: false, reason: "host_cooldown_active" };
  return { allowed: true, reason: null };
}
