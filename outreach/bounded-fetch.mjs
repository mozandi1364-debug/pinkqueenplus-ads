// Bounded, opt-in HTML transport for a future Cloudflare Workers discovery pilot.
// Call only after robots.txt has been fetched and evaluated. This module performs no
// scheduling, persistence, candidate import, or outreach. Use the deployed Workers
// global fetch: Cloudflare blocks direct IP targets and DNS results in non-public ranges.
import {
  DISCOVERY_LIMITS,
  canStartDiscoveryRequest,
  evaluateHtmlResponse,
  evaluateRedirect,
  isAllowedDiscoveryUrl
} from "./discovery-policy.mjs";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

async function readBoundedBody(response, maxBytes) {
  if (!response.body) return { ok: true, text: "", bytes: 0 };
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maxBytes) {
        await reader.cancel("response_size_limit");
        return { ok: false, reason: "response_too_large", bytes };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder().decode(joined), bytes };
}

export async function fetchBoundedDiscoveryHtml({
  url,
  homepageUrl,
  robotsAllowed,
  crawlDelaySeconds = 0,
  fetcher = globalThis.fetch,
  requestCount = 0,
  bytesRead = 0,
  elapsedMs = 0,
  hostCooldownUntil = 0,
  now = Date.now()
} = {}) {
  if (robotsAllowed !== true) return { ok: false, reason: "robots_permission_required" };
  if (typeof fetcher !== "function") return { ok: false, reason: "fetch_unavailable" };
  if (!isAllowedDiscoveryUrl(url, homepageUrl)) return { ok: false, reason: "url_not_allowed" };
  const delay = Number(crawlDelaySeconds);
  if (!Number.isFinite(delay) || delay < 0) return { ok: false, reason: "invalid_robots_crawl_delay" };
  if (hostCooldownUntil > now) return { ok: false, reason: "host_cooldown_active" };

  const startedAt = Date.now();
  const visited = [new URL(url).href];
  let currentUrl = visited[0];
  let requests = requestCount;
  let totalBytes = bytesRead;

  for (let redirects = 0; redirects <= DISCOVERY_LIMITS.maxRedirects; redirects += 1) {
    const elapsed = elapsedMs + (Date.now() - startedAt);
    const gate = canStartDiscoveryRequest({
      robotsAllowed: true,
      requestCount: requests,
      bytesRead: totalBytes,
      elapsedMs: elapsed,
      hostCooldownUntil,
      now: Date.now()
    });
    if (!gate.allowed) return { ok: false, reason: gate.reason, requests, bytesRead: totalBytes };

    const remainingTimeMs = DISCOVERY_LIMITS.maxElapsedMs - elapsed;
    if (remainingTimeMs <= 0) return { ok: false, reason: "tick_time_budget_exhausted", requests, bytesRead: totalBytes };
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort("discovery_timeout"),
      Math.min(DISCOVERY_LIMITS.timeoutMs, remainingTimeMs)
    );
    let response;
    requests += 1;
    try {
      response = await fetcher(currentUrl, {
        method: "GET",
        redirect: "manual",
        headers: { Accept: "text/html,application/xhtml+xml" },
        signal: controller.signal
      });
    } catch (error) {
      clearTimeout(timeout);
      return {
        ok: false,
        reason: controller.signal.aborted ? "request_timeout" : "network_request_failed",
        requests,
        bytesRead: totalBytes
      };
    }

    if (REDIRECT_STATUSES.has(response.status)) {
      const location = response.headers.get("Location");
      if (!location) { clearTimeout(timeout); return { ok: false, reason: "redirect_location_missing", requests, bytesRead: totalBytes }; }
      let target;
      try { target = new URL(location, currentUrl).href; }
      catch { clearTimeout(timeout); return { ok: false, reason: "invalid_redirect_location", requests, bytesRead: totalBytes }; }
      const redirect = evaluateRedirect({
        fromUrl: currentUrl,
        toUrl: target,
        visitedUrls: visited,
        redirectCount: redirects
      });
      if (!redirect.allowed) { clearTimeout(timeout); return { ok: false, reason: redirect.reason, requests, bytesRead: totalBytes }; }
      if (response.body) await response.body.cancel("validated_redirect");
      clearTimeout(timeout);
      currentUrl = redirect.url;
      visited.push(currentUrl);
      continue;
    }

    const contentType = response.headers.get("Content-Type") || "";
    const declaredHeader = response.headers.get("Content-Length");
    const declaredBytes = declaredHeader === null ? null : Number(declaredHeader);
    const remainingTickBytes = DISCOVERY_LIMITS.maxTotalBytesPerTick - totalBytes;
    const headerCheck = evaluateHtmlResponse({
      status: response.status,
      contentType,
      declaredBytes,
      remainingTickBytes
    });
    if (!headerCheck.accepted) {
      if (response.body) await response.body.cancel("response_rejected");
      clearTimeout(timeout);
      return { ok: false, reason: headerCheck.reason, requests, bytesRead: totalBytes };
    }

    let body;
    try {
      body = await readBoundedBody(response, Math.min(
        DISCOVERY_LIMITS.maxResponseBytes,
        remainingTickBytes
      ));
    } catch {
      clearTimeout(timeout);
      return { ok: false, reason: controller.signal.aborted ? "request_timeout" : "response_read_failed", requests, bytesRead: totalBytes };
    }
    clearTimeout(timeout);
    if (!body.ok) return { ok: false, reason: body.reason, requests, bytesRead: totalBytes + body.bytes };
    const finalCheck = evaluateHtmlResponse({
      status: response.status,
      contentType,
      declaredBytes,
      observedBytes: body.bytes,
      remainingTickBytes
    });
    if (!finalCheck.accepted) return { ok: false, reason: finalCheck.reason, requests, bytesRead: totalBytes + body.bytes };
    totalBytes += body.bytes;
    return {
      ok: true,
      url: currentUrl,
      status: response.status,
      contentType,
      body: body.text,
      requests,
      bytesRead: totalBytes,
      requiredHostCooldownMs: Math.max(
        DISCOVERY_LIMITS.minHostCooldownMs,
        Math.ceil(delay * 1000)
      )
    };
  }

  return { ok: false, reason: "redirect_limit_reached", requests, bytesRead: totalBytes };
}
