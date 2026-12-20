import { analyzeAdvertisement, rankPublishers } from "./core/engine.mjs";

const SCOPES = ["neighborhood","city","region","province","country","continent","global"];
const LEVELS = new Map(SCOPES.map((value, index) => [value, index]));
const CHANNELS = new Set(["website","telegram","instagram","youtube","tiktok","x","facebook","linkedin","newsletter","podcast","other"]);

function clean(value) { return String(value ?? "").trim(); }
function lower(value) { return clean(value).toLocaleLowerCase(); }
function safeHttpUrl(value) {
  try {
    const url = new URL(value);
    return ["http:","https:"].includes(url.protocol) && !url.username && !url.password;
  } catch { return false; }
}
function unique(values) { return [...new Set((values ?? []).map(lower).filter(Boolean))]; }

export function validateCampaignInput(input = {}) {
  const errors = [];
  if (!clean(input.id)) errors.push("advertisement id is required");
  if (!clean(input.title)) errors.push("title is required");
  if (!clean(input.description)) errors.push("description is required");
  if (!clean(input.category)) errors.push("category is required");
  if (input.destinationUrl && !safeHttpUrl(input.destinationUrl)) errors.push("destinationUrl must be a safe HTTP or HTTPS URL");
  if (input.scopeLevel && !LEVELS.has(input.scopeLevel)) errors.push("scopeLevel is invalid");
  if (input.targetCountryCode && !/^[A-Z]{2}$/i.test(clean(input.targetCountryCode))) errors.push("targetCountryCode must be a two-letter country code");
  return { valid: errors.length === 0, errors };
}

export function buildCampaignPlan({ advertisement = {}, publishers = [], scopeLevel = "city", planVersion = 1, maxMatches = 12 } = {}) {
  const validation = validateCampaignInput(advertisement);
  if (!validation.valid) return { ready: false, errors: validation.errors, matches: [] };
  if (!LEVELS.has(scopeLevel)) return { ready: false, errors: ["scopeLevel is invalid"], matches: [] };
  if (!Number.isInteger(planVersion) || planVersion < 1) return { ready: false, errors: ["planVersion must be a positive integer"], matches: [] };
  const analysis = analyzeAdvertisement(advertisement);
  const target = analysis.target;
  const ranked = rankPublishers({ ...advertisement, targetCountryCode: target.countryCode }, publishers)
    .filter(match => {
      const publisher = publishers.find(item => item.id === match.publisherId);
      if (!publisher) return false;
      if (LEVELS.get(scopeLevel) <= LEVELS.get("city") && target.city && lower(publisher.cityName) !== lower(target.city)) return false;
      if (LEVELS.get(scopeLevel) <= LEVELS.get("region") && target.region && publisher.region && lower(publisher.region) !== lower(target.region)) return false;
      if (target.countryCode && scopeLevel !== "global" && String(publisher.countryCode ?? "").toUpperCase() !== target.countryCode) return false;
      return true;
    })
    .slice(0, Math.max(1, Math.min(50, Number(maxMatches) || 12)))
    .map((match, index) => ({
      rank: index + 1,
      publisherId: match.publisherId,
      score: match.score,
      reasons: match.reasons,
      evidenceQuality: match.evidenceQuality,
      status: "suggested_not_contacted"
    }));
  const channels = unique(ranked.map(match => {
    const publisher = publishers.find(item => item.id === match.publisherId);
    return publisher?.channelType;
  }));
  const areas = unique(ranked.map(match => {
    const publisher = publishers.find(item => item.id === match.publisherId);
    return [publisher?.cityName, publisher?.region, publisher?.countryCode].filter(Boolean).join(", ");
  }));
  return {
    ready: true,
    planVersion,
    createdAt: new Date().toISOString(),
    advertisementId: advertisement.id,
    objective: "Increase relevant local brand visibility and measure real interactions without guaranteeing outcomes.",
    scope: { level: scopeLevel, countryCode: target.countryCode, region: target.region, city: target.city },
    analysis,
    recommendedPublisherCount: ranked.length,
    recommendedChannels: channels,
    suggestedGeographicAreas: areas,
    matches: ranked,
    approvalRequired: true,
    executionEnabled: false,
    disclosure: "Recommendations are not bookings or confirmed placements. No publisher is contacted and no campaign is published by this plan.",
    limitations: [
      "Publisher matching is a relevance estimate based on supplied profile fields.",
      "Self-reported audience figures are not independently verified unless evidence status says verified.",
      "Visibility signals do not prove brand awareness, sales or business growth.",
      "A human must review and approve this exact plan version before any future execution."
    ]
  };
}

export function validateMeasurementEvent(event = {}) {
  const errors = [];
  const allowed = new Set(["impression","landing_view","outbound_click","contact_click","lead_confirmed","purchase_confirmed"]);
  if (!allowed.has(event.eventType)) errors.push("eventType is invalid");
  if (!clean(event.eventId) && !clean(event.idempotencyKey)) errors.push("eventId or idempotencyKey is required");
  if (!clean(event.eventTime) || Number.isNaN(Date.parse(event.eventTime))) errors.push("eventTime must be a valid ISO-compatible timestamp");
  if (!["valid","pending","invalid"].includes(event.validityStatus)) errors.push("validityStatus is invalid");
  if (!["granted","not_required","denied","unknown"].includes(event.consentState)) errors.push("consentState is invalid");
  if (event.coarseCountryCode && !/^[A-Z]{2}$/i.test(clean(event.coarseCountryCode))) errors.push("coarseCountryCode must be a two-letter code");
  if (event.rawIp || event.preciseLatitude != null || event.preciseLongitude != null || event.fingerprint) errors.push("precise location, raw IP and device fingerprint data are not accepted");
  if (event.consentState === "denied" && event.validityStatus === "valid") errors.push("an event without required consent cannot be marked valid");
  return { valid: errors.length === 0, errors };
}

export function buildCampaignSummary({ events = [], matches = [], periodLabel = "selected period" } = {}) {
  const valid = events.filter(event => validateMeasurementEvent(event).valid && event.validityStatus === "valid");
  const count = type => valid.filter(event => event.eventType === type).length;
  return {
    periodLabel,
    observed: {
      impressions: count("impression"),
      landingViews: count("landing_view"),
      outboundClicks: count("outbound_click"),
      contactClicks: count("contact_click"),
      confirmedLeads: count("lead_confirmed"),
      confirmedPurchases: count("purchase_confirmed")
    },
    suggestedPublishers: matches.length,
    awareness: { status: "not_measured", statement: "Brand awareness has not been measured. Impressions and clicks are activity signals, not proof of recognition." },
    dataQuality: { received: events.length, valid: valid.length, rejectedOrPending: events.length - valid.length },
    nextStep: valid.length ? "Review the observed interactions and compare them with the campaign objective." : "Complete setup and wait for validated measurement events; no performance conclusion is available yet."
  };
}
