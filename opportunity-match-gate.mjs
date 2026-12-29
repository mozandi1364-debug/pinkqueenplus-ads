import { evaluateOpportunityEligibility } from "./opportunity-fit.mjs";
import { scorePublisherMatch, validateMatchCriteria } from "./matching.mjs";

const hardConstraintsMatch = (candidate, criteria) => {
  const same = (left, right) => String(left ?? "").trim().toLocaleLowerCase("en-US") === String(right ?? "").trim().toLocaleLowerCase("en-US");
  if (criteria.category && !same(candidate.category, criteria.category)) return false;
  if (criteria.country && !same(candidate.country, criteria.country)) return false;
  if (criteria.language && !same(candidate.language, criteria.language)) return false;
  if (criteria.mediaFormat) {
    const formats = Array.isArray(candidate.media_formats) ? candidate.media_formats : [candidate.media_format];
    if (!formats.some(format => same(format, criteria.mediaFormat))) return false;
  }
  if (criteria.minMonthlyReach > 0 && candidate.monthly_reach < criteria.minMonthlyReach) return false;
  return true;
};

const validTimestamp = value => {
  if (typeof value !== "string" || value.length < 20) return false;
  if (value[4] !== "-" || value[7] !== "-" || value[10] !== "T" ||
      value[13] !== ":" || value[16] !== ":") return false;
  return Number.isFinite(Date.parse(value)) && /(?:Z|[+-]\d{2}:\d{2})$/.test(value);
};

export function prepareOpportunityMatch(opportunity, rawCriteria, options = {}) {
  const now = options.now instanceof Date ? options.now.getTime() : Number(options.now ?? Date.now());
  const candidateId = typeof options.candidateId === "string" ? options.candidateId.trim() : "";
  if (!Number.isFinite(now) || !candidateId || candidateId.length > 100) {
    return { status: "invalid_input", eligible: false, reasons: ["A valid review time and opaque candidate ID are required."] };
  }

  const criteriaResult = validateMatchCriteria(rawCriteria);
  if (!criteriaResult.ok) {
    return { status: "invalid_criteria", eligible: false, reasons: [criteriaResult.error] };
  }

  const gate = evaluateOpportunityEligibility(opportunity);
  const availability = opportunity?.opportunity?.availability || {};
  const moderation = opportunity?.moderation || {};
  const reasons = [...gate.reasons];

  if (!validTimestamp(availability.confirmedAt) || Date.parse(availability.confirmedAt) > now ||
      !validTimestamp(availability.expiresAt) || Date.parse(availability.expiresAt) <= now ||
      Date.parse(availability.confirmedAt) >= Date.parse(availability.expiresAt)) {
    reasons.push("A dated publisher availability confirmation with a later, unexpired expiry is required.");
  }
  if (!validTimestamp(moderation.reviewedAt) || Date.parse(moderation.reviewedAt) > now) {
    reasons.push("A valid ISO-dated moderation review is required.");
  }
  if (!validTimestamp(opportunity?.evidence?.ownershipReviewedAt) ||
      Date.parse(opportunity.evidence.ownershipReviewedAt) > now) {
    reasons.push("A dated human ownership or authority review is required.");
  }
  const ownershipUrl = opportunity?.evidence?.ownershipOrAuthorityUrl;
  try {
    const url = new URL(ownershipUrl);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) throw new Error("invalid");
  } catch {
    reasons.push("A valid HTTPS publisher ownership or authority evidence URL is required.");
  }
  const publisher = opportunity?.publisher || {};
  const item = opportunity?.opportunity || {};
  for (const [label, value] of [
    ["publisher title", publisher.displayTitle],
    ["country", publisher.country],
    ["language", publisher.language],
    ["category", publisher.category],
    ["opportunity description", item.description],
    ["at least one format", Array.isArray(item.formats) ? item.formats[0] : ""]
  ]) {
    if (typeof value !== "string" || !value.trim()) reasons.push("Required approved " + label + " is missing.");
  }
  if (opportunity?.controls?.automatedOutreach !== false) {
    reasons.push("Automated outreach must remain disabled.");
  }
  if (reasons.length) return { status: "review_required", eligible: false, reasons };

  const criteria = criteriaResult.criteria;
  const monthlyReach = opportunity.evidence?.monthlyReach || {};
  let verifiedReach = 0;
  if (monthlyReach.verification === "verified" &&
      Number.isSafeInteger(monthlyReach.value) && monthlyReach.value >= 0 &&
      validTimestamp(monthlyReach.verifiedAt) && Date.parse(monthlyReach.verifiedAt) <= now) {
    try {
      const verificationUrl = new URL(monthlyReach.verificationUrl);
      if (verificationUrl.protocol === "https:" && !verificationUrl.username && !verificationUrl.password) {
        verifiedReach = monthlyReach.value;
      }
    } catch {
      // Unverifiable metrics remain excluded from reach matching.
    }
  }

  const formats = Array.isArray(item.formats) ? item.formats.filter(value => typeof value === "string" && value.trim()) : [];
  const selectedFormat = criteria.mediaFormat
    ? formats.find(value => value.trim().toLocaleLowerCase("en-US") === criteria.mediaFormat.trim().toLocaleLowerCase("en-US"))
    : formats[0] || "";
  const candidate = {
    title: opportunity.publisher?.displayTitle || "",
    category: opportunity.publisher?.category || "",
    country: opportunity.publisher?.country || "",
    language: opportunity.publisher?.language || "",
    media_format: selectedFormat,
    media_formats: formats,
    description: opportunity.opportunity?.description || "",
    audience_description: opportunity.opportunity?.audienceContext || "",
    monthly_reach: verifiedReach,
    metrics_status: monthlyReach.verification === "verified" &&
      validTimestamp(monthlyReach.verifiedAt) && Date.parse(monthlyReach.verifiedAt) <= now &&
      (() => { try { const url = new URL(monthlyReach.verificationUrl); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; } })()
      ? "verified" : monthlyReach.provenance === "publisher_reported" ? "publisher_reported_not_verified" : "not_declared"
  };

  if (!hardConstraintsMatch(candidate, criteria)) {
    return { status: "hard_constraint_mismatch", eligible: false, reasons: ["The approved opportunity does not satisfy every explicitly selected hard constraint."] };
  }

  const match = scorePublisherMatch(candidate, criteria);
  const explanation = {
    scoreType: "rule_based_fit_score_not_probability",
    scoreMeaning: "A weighted summary of the selected criteria only; it is not a prediction or guarantee of campaign results.",
    matchedFactors: match.factors.filter(factor => factor.matched === true || (typeof factor.matched === "number" && factor.matched > 0)).map(factor => ({
      factor: factor.factor,
      detail: factor.detail,
      matched: factor.matched
    })),
    unmatchedFactors: match.factors.filter(factor => factor.matched === false || factor.matched === 0).map(factor => ({
      factor: factor.factor,
      detail: factor.detail,
      matched: factor.matched
    })),
    metricsCaveat: candidate.metrics_status === "verified"
      ? "Reach is marked verified in the supplied evidence record; its scope and date still require human review."
      : candidate.metrics_status === "publisher_reported_not_verified"
        ? "Audience reach is publisher-reported and unverified; it was not used to satisfy a minimum-reach requirement."
        : "No verified audience-reach value was supplied."
  };

  return {
    status: "ready_for_match_preview",
    eligible: true,
    candidate: { id: candidateId, ...candidate },
    match,
    explanation,
    evidence: {
      ownership: "human_review_approved",
      moderation: "approved",
      availability: "publisher_confirmed_unexpired",
      metrics: candidate.metrics_status
    },
    contact: "not_performed",
    publication: "not_performed"
  };
}
