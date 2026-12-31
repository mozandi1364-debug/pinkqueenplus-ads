/**
 * Conservative, offline publisher provenance gate.
 *
 * This module evaluates supplied evidence records; it does not fetch URLs,
 * verify DNS, establish legal ownership, or approve publishers. Evidence
 * assertions must be independently checked by a human/system upstream.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_DAYS = 90;

function validUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function freshEvidence(item, now) {
  if (!item || !validUrl(item.url) || typeof item.excerpt !== "string" ||
      !item.excerpt.trim() || typeof item.observedAt !== "string") return false;
  const observed = Date.parse(item.observedAt);
  return Number.isFinite(observed) && observed <= now &&
    now - observed <= MAX_AGE_DAYS * DAY_MS;
}

function sameOrigin(a, b) {
  try { return new URL(a).origin === new URL(b).origin; }
  catch { return false; }
}

/**
 * @param {object} input
 * @param {string} input.homepageUrl
 * @param {string} input.claimedRelationship caller-supplied claim (never proof)
 * @param {Array<object>} input.evidence
 * @param {number} [input.now] epoch milliseconds, injectable for tests
 */
export function evaluatePublisherProvenance(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  if (!validUrl(input.homepageUrl)) {
    return { status: "unverified_claim", eligibleForHumanReview: false, reasons: ["invalid_homepage_url"] };
  }

  const usable = evidence.filter(item => freshEvidence(item, now));
  const domainControl = usable.some(item =>
    item.kind === "domain_control" &&
    item.verification?.verified === true &&
    ["dns_txt", "well_known_file"].includes(item.verification?.method) &&
    sameOrigin(item.url, input.homepageUrl)
  );

  const relationship = usable.some(item =>
    item.kind === "official_relationship" &&
    item.sourceClass === "official_registry_or_authority" &&
    item.independent === true &&
    item.entityMatch === true &&
    !sameOrigin(item.url, input.homepageUrl)
  );

  const directoryOnly = usable.length > 0 &&
    usable.every(item => item.kind === "directory_listing");

  if (directoryOnly) {
    return { status: "unverified_claim", eligibleForHumanReview: false, reasons: ["directory_is_discovery_only"] };
  }
  if (!domainControl) {
    return { status: "unverified_claim", eligibleForHumanReview: false, reasons: ["independent_domain_control_evidence_missing"] };
  }
  if (!relationship) {
    return { status: "domain_control_evidenced", eligibleForHumanReview: false, reasons: ["independent_official_relationship_corroboration_missing"] };
  }

  return {
    status: "human_review_required",
    eligibleForHumanReview: true,
    reasons: ["domain_control_and_independent_relationship_evidence_present"],
    approval: "human_approval_required"
  };
}
