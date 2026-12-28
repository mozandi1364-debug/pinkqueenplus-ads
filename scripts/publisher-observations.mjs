// Pure mapper from bounded probe output to draft page-observation rows.
// No network access, database writes, contact extraction, or listing creation.
const ROBOTS = new Set(["fetched", "not_found", "denied", "unavailable"]);
const EVIDENCE = new Set([
  "advertising_language", "media_kit_link", "sponsorship_language",
  "partnership_language", "no_signal", "inconclusive"
]);

function safeHost(value) {
  const host = String(value || "").trim().toLowerCase().replace(/^www\./, "");
  return /^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(host) ? host : null;
}

function safePublicText(value, maximum) {
  if (typeof value !== "string") return null;
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\\.[A-Z]{2,}/gi, "[redacted]")
    .replace(/\\+?\\d[\\d\\s().-]{7,}\\d/g, "[redacted]")
    .slice(0, maximum);
}

function safeTimestamp(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function buildPublisherObservationRows(results, { maxDomains = 25, maxRows = 150 } = {}) {
  if (!Array.isArray(results) || results.length > maxDomains) {
    throw new TypeError("results must be an array within the configured domain limit");
  }
  const rows = [];
  const seen = new Set();
  for (const result of results) {
    const host = safeHost(result?.domain);
    const observedAt = safeTimestamp(result?.observedAt);
    const robotsStatus = ROBOTS.has(result?.robotsStatus) ? result.robotsStatus : "unavailable";
    if (!host || !observedAt || !Array.isArray(result?.pages)) continue;
    for (const page of result.pages) {
      if (rows.length >= maxRows) return rows;
      if (!page || typeof page.path !== "string" || !page.path.startsWith("/") || page.path.startsWith("//")) continue;
      let pageUrl;
      try {
        pageUrl = new URL(page.finalUrl || page.path, "https://" + host);
      } catch {
        continue;
      }
      if (pageUrl.protocol !== "https:" || pageUrl.hostname.replace(/^www\./, "") !== host || pageUrl.username || pageUrl.password) continue;
      // Query strings and fragments can carry tracking tokens or personal data; persist path only.
      pageUrl.search = "";
      pageUrl.hash = "";
      const pageKey = host + ":" + observedAt + ":" + pageUrl.pathname;
      if (seen.has(pageKey)) continue;
      seen.add(pageKey);
      const fetched = page.status === "fetched";
      const hasAdSignal = fetched && (
        (Array.isArray(page.signals) && page.signals.includes("advertising_language")) ||
        (Array.isArray(page.adLinks) && page.adLinks.length > 0)
      );
      const evidenceType = !fetched ? "inconclusive" : hasAdSignal ? "advertising_language" : "no_signal";
      if (!EVIDENCE.has(evidenceType)) continue;
      const httpStatus = Number.isInteger(page.httpStatus) && page.httpStatus >= 100 && page.httpStatus <= 599
        ? page.httpStatus : null;
      const pagePath = pageUrl.pathname;
      rows.push({
        observation_id: host + ":" + observedAt + ":" + pagePath,
        normalized_host: host,
        page_url: pageUrl.href,
        observed_at: observedAt,
        http_status: httpStatus,
        robots_status: robotsStatus,
        page_title: fetched ? safePublicText(page.title, 180) : null,
        page_description: fetched ? safePublicText(page.description, 300) : null,
        evidence_type: evidenceType,
        evidence_excerpt: null,
        review_status: "needs_human_review"
      });
    }
  }
  return rows;
}
