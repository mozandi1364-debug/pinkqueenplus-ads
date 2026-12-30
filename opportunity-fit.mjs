// Explainable, local-only fit preview for a publisher's structured opportunity draft.
// This is not an approval, availability check, ranking, or replacement for server-side policy.
const STOP_WORDS = new Set(["the","and","for","with","from","that","this","into","your","you","are","our","their","about","have","has","will","can","who","what","when","where","how","looking","need","want","via","per","use","using","into","les","des","pour","avec","und","der","die","das","für","mit","von","uma","para","com","que"]);
const SENSITIVE_TERMS = new Set(["race","ethnicity","religion","sexuality","sexual","gender","disability","diagnosis","politics","political","union","immigration","health","medical"]);

function tokens(value) {
  return String(value ?? "").normalize("NFKC").toLocaleLowerCase()
    .match(/[\p{L}\p{N}]{3,}/gu) || [];
}

function uniqueTerms(value) {
  return [...new Set(tokens(value).filter(term => !STOP_WORDS.has(term)))];
}

export function evaluateOpportunityEligibility(opportunity) {
  const reasons = [];
  if (!opportunity || opportunity.schema !== "pinkqueenplus.opportunity/1.0") {
    return { eligible: false, reasons: ["A valid structured opportunity record is required."] };
  }
  if (opportunity.status !== "approved") reasons.push("The opportunity is not moderation-approved.");
  if (opportunity.moderation?.status !== "approved") reasons.push("A current moderation approval record is required.");
  if (opportunity.evidence?.ownershipReview !== "approved") reasons.push("Publisher ownership or authority evidence is not approved.");
  if (opportunity.opportunity?.availability?.status !== "confirmed") reasons.push("The publisher has not confirmed current availability.");
  if (opportunity.controls?.advertiserContact !== "authorized") reasons.push("The publisher has not authorized advertiser contact.");
  if (opportunity.controls?.automatedPublication !== false) reasons.push("Automated publication must remain disabled.");
  if (opportunity.collaboration?.mode !== "direct_between_parties" ||
      opportunity.collaboration?.platformRole !== "discovery_and_matching_only") {
    reasons.push("The platform role must remain limited to discovery and matching, with collaboration decided directly by the parties.");
  }
  return { eligible: reasons.length === 0, reasons };
}

export function previewOpportunityFit(opportunity, campaignBrief) {
  const brief = String(campaignBrief ?? "").normalize("NFKC").trim().slice(0, 320);
  if (!opportunity || opportunity.schema !== "pinkqueenplus.opportunity/1.0") {
    return { status: "invalid_opportunity", eligibleForAdvertiserMatching: false, matchedTerms: [], unmatchedTerms: [], reviewItems: [] };
  }
  if (!brief) {
    return { status: "brief_required", eligibleForAdvertiserMatching: false, matchedTerms: [], unmatchedTerms: [], reviewItems: [] };
  }
  const terms = uniqueTerms(brief);
  const sensitive = terms.filter(term => SENSITIVE_TERMS.has(term));
  if (sensitive.length) {
    return { status: "unsupported_sensitive_targeting", eligibleForAdvertiserMatching: false, matchedTerms: [], unmatchedTerms: terms, reviewItems: [], rejectedTerms: sensitive };
  }

  const publisher = opportunity.publisher || {};
  const item = opportunity.opportunity || {};
  const searchableText = [
    publisher.displayTitle, publisher.country, publisher.language, publisher.category,
    item.description, item.audienceContext, ...(Array.isArray(item.formats) ? item.formats : [])
  ].join(" ");
  const available = new Set(uniqueTerms(searchableText));
  const matchedTerms = terms.filter(term => available.has(term));
  const unmatchedTerms = terms.filter(term => !available.has(term));
  const availability = item.availability?.status || "unknown";
  const eligibility = evaluateOpportunityEligibility(opportunity);
  const reviewItems = [
    "Publisher confirmation and moderation are required before publication.",
    availability === "confirmed" ? "Availability is marked confirmed in this draft; verify it with the publisher before any agreement." : "Availability has not been confirmed by the publisher.",
    opportunity.evidence?.ownershipReview === "approved" ? "Ownership evidence has a review status; verify the current moderation record." : "Publisher ownership or authority evidence still requires human review.",
    opportunity.evidence?.monthlyReach?.verification === "verified" ? "Reach has a verified label; confirm the evidence scope and date." : "Audience metrics are not independently verified."
  ];

  return {
    status: opportunity.status === "draft" ? "draft_fit_preview" : "review_required_fit_preview",
    eligibleForAdvertiserMatching: false,
    method: "exact_term_overlap_only",
    termCoverage: { matched: matchedTerms.length, total: terms.length },
    matchedTerms,
    unmatchedTerms,
    reviewItems
  };
}
