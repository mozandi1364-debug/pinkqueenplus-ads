/**
 * Offline publisher provenance evidence-shape evaluator.
 *
 * This module NEVER authenticates evidence. Every input field is untrusted,
 * including verified/independent/entityMatch booleans. A positive shape check
 * is diagnostic only and can never authorize human review or inventory.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_AGE_DAYS = 90;

function validUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch { return false; }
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

export function evaluatePublisherProvenance(input = {}) {
  const now = Number.isFinite(input.now) ? input.now : Date.now();
  const evidence = Array.isArray(input.evidence) ? input.evidence : [];
  const fail = (reason) => ({
    status: "unverified_claim",
    eligibleForHumanReview: false,
    eligibleForInventoryApproval: false,
    reasons: [reason]
  });

  if (!validUrl(input.homepageUrl)) return fail("invalid_homepage_url");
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

  if (directoryOnly) return fail("directory_is_discovery_only");
  if (!domainControl) return fail("domain_control_assertion_missing_or_invalid");
  if (!relationship) return fail("official_relationship_assertion_missing_or_invalid");

  return {
    status: "untrusted_evidence_assertions",
    eligibleForHumanReview: false,
    eligibleForInventoryApproval: false,
    reasons: ["evidence_shape_complete_but_assertions_are_unauthenticated"],
    nextRequiredBoundary: "trusted_verifier_must_independently_validate_domain_challenge_and_official_source"
  };
}
