/**
 * Deterministic Pinky Intelligence core.
 * Pure functions only: no network, persistence, LLM, tracking or side effects.
 * This module is safe to test independently before connecting production systems.
 */

const norm = value => String(value ?? "").trim().toLocaleLowerCase();
const unique = values => [...new Set((values ?? []).map(norm).filter(Boolean))];

export function validatePublisherIntake(input = {}) {
  const errors = [];
  if (!String(input.displayName ?? "").trim()) errors.push("displayName is required");
  if (!["website","telegram","instagram","youtube","tiktok","x","facebook","linkedin","newsletter","podcast","other"].includes(input.channelType)) errors.push("channelType is invalid");
  try {
    const url = new URL(input.publicUrl);
    if (!["http:","https:"].includes(url.protocol)) errors.push("publicUrl must use HTTP or HTTPS");
    if (url.username || url.password) errors.push("publicUrl must not contain embedded credentials");
    if (url.hostname === "localhost" || url.hostname.endsWith(".localhost") || url.hostname === "127.0.0.1" || url.hostname === "::1") errors.push("publicUrl must not point to localhost");
  } catch { errors.push("publicUrl must be a valid absolute URL"); }
  if (!/^[A-Z]{2}$/.test(String(input.countryCode ?? "").toUpperCase())) errors.push("countryCode must be an ISO 3166-1 alpha-2 code");
  if (!String(input.cityName ?? "").trim()) errors.push("cityName is required");
  if (!String(input.category ?? "").trim()) errors.push("category is required");
  return { valid: errors.length === 0, errors };
}

export function analyzeAdvertisement(ad = {}) {
  const missing = [];
  for (const field of ["title","description","category"]) {
    if (!String(ad[field] ?? "").trim()) missing.push(field);
  }
  const keywords = unique([
    ...(ad.keywords ?? []),
    ad.category,
    ...(String(ad.title ?? "").match(/[\p{L}\p{N}]{3,}/gu) ?? [])
  ]);
  const target = {
    countryCode: String(ad.targetCountryCode ?? "").toUpperCase() || null,
    region: String(ad.targetRegion ?? "").trim() || null,
    city: String(ad.targetCity ?? "").trim() || null,
    languages: unique(ad.targetLanguages ?? [])
  };
  return {
    ready: missing.length === 0,
    missingFields: missing,
    normalizedCategory: norm(ad.category),
    keywords,
    target,
    warnings: [
      ...(!target.countryCode ? ["No target country supplied; local geographic matching is limited."] : []),
      ...(!target.city && !target.region ? ["No target city or region supplied."] : []),
      ["brand awareness cannot be proven from impressions alone"]
    ].flat()
  };
}

export function scorePublisher(ad, publisher) {
  const reasons = [];
  let score = 0;
  const adCategory = norm(ad.category);
  const publisherCategory = norm(publisher.category);
  if (adCategory && publisherCategory && adCategory === publisherCategory) {
    score += 30; reasons.push("category_match");
  } else if (adCategory && (publisher.topics ?? []).some(x => norm(x) === adCategory)) {
    score += 20; reasons.push("topic_match");
  }
  const targetLanguages = unique(ad.targetLanguages);
  const publisherLanguages = unique(publisher.languages);
  if (targetLanguages.length && targetLanguages.some(x => publisherLanguages.includes(x))) {
    score += 20; reasons.push("language_match");
  }
  const country = String(ad.targetCountryCode ?? "").toUpperCase();
  if (country && country === String(publisher.countryCode ?? "").toUpperCase()) {
    score += 20; reasons.push("country_match");
  }
  const city = norm(ad.targetCity);
  if (city && city === norm(publisher.cityName)) {
    score += 15; reasons.push("city_match");
  }
  const channelFit = unique(ad.preferredChannels);
  if (!channelFit.length || channelFit.includes(norm(publisher.channelType))) {
    score += 10; reasons.push("channel_compatible");
  }
  if (publisher.status === "active") {
    score += 5; reasons.push("publisher_active");
  }
  const verified = publisher.verificationStatus === "verified";
  const evidenceQuality = verified ? "high" :
    publisher.verificationStatus === "submitted_for_review" ? "medium" : "low";
  return {
    score: Math.min(100, score),
    reasons,
    evidenceQuality,
    eligible: publisher.status === "active" && score >= 25
  };
}

export function rankPublishers(ad, publishers = []) {
  return publishers
    .map(publisher => ({ publisherId: publisher.id, ...scorePublisher(ad, publisher) }))
    .filter(match => match.eligible)
    .sort((a,b) => b.score - a.score || a.publisherId.localeCompare(b.publisherId));
}

const validTypes = new Set(["impression","landing_view","outbound_click","contact_click","lead_confirmed","purchase_confirmed"]);

export function aggregateCampaignEvents(events = [], { from, to } = {}) {
  const seen = new Set();
  const totals = {
    impressions: 0, landingViews: 0, outboundClicks: 0,
    contactClicks: 0, confirmedLeads: 0, confirmedPurchases: 0,
    rejectedEvents: 0
  };
  for (const event of events) {
    if (!validTypes.has(event.eventType) || event.validityStatus !== "valid") {
      totals.rejectedEvents++; continue;
    }
    if (from && event.eventTime < from) continue;
    if (to && event.eventTime > to) continue;
    const dedupe = event.idempotencyKey || event.id;
    if (dedupe && seen.has(dedupe)) continue;
    if (dedupe) seen.add(dedupe);
    const key = ({
      impression:"impressions", landing_view:"landingViews",
      outbound_click:"outboundClicks", contact_click:"contactClicks",
      lead_confirmed:"confirmedLeads", purchase_confirmed:"confirmedPurchases"
    })[event.eventType];
    totals[key]++;
  }
  return totals;
}

export function buildLocalVisibilityReport({ events = [], activePlacementAreas = [], periodLabel = "selected period" } = {}) {
  const metrics = aggregateCampaignEvents(events);
  const areas = unique(activePlacementAreas);
  return {
    periodLabel,
    observedImpressions: metrics.impressions,
    estimatedUniqueReach: null,
    activePlacementAreaCount: areas.length,
    geographicAreas: areas,
    awarenessClaim: "not_measured",
    status: metrics.impressions > 0 ? "observed_activity" : "insufficient_data",
    explanation: metrics.impressions > 0
      ? "Valid ad exposures were recorded. This is a visibility signal, not proof of public brand recognition."
      : "There is not enough validated exposure data to report local visibility yet."
  };
}

export function assertApprovalForPlan({ approvedPlanVersionId, requestedPlanVersionId }) {
  return Boolean(approvedPlanVersionId && requestedPlanVersionId &&
    approvedPlanVersionId === requestedPlanVersionId);
}
