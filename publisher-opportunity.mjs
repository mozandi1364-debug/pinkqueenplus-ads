import { analyzePublisherProfile } from "./publisher-coach.mjs";

const clean = value => String(value ?? "").trim().replace(/\s+/g, " ");

export function buildStructuredOpportunity(input = {}) {
  const profile = Object.fromEntries(Object.keys(input).map(key => [key, clean(input[key])]));
  const analysis = analyzePublisherProfile(profile);
  if (!analysis.canPrepareDraft) return null;

  const monthlyReach = profile.monthlyReach ? Number(profile.monthlyReach) : null;
  const hasMetricsEvidence = Boolean(profile.metricsEvidenceUrl);

  return {
    schema: "pinkqueenplus.opportunity/1.0",
    status: "draft",
    publisher: {
      displayTitle: profile.title,
      website: profile.website || null,
      country: profile.country,
      language: profile.language,
      category: profile.category,
      publicEnquiryRoute: profile.contact
    },
    opportunity: {
      description: profile.description,
      formats: [profile.mediaFormat],
      audienceContext: profile.audienceDescription,
      availability: {
        status: "not_confirmed",
        confirmationRequiredFrom: "publisher"
      }
    },
    evidence: {
      ownershipOrAuthorityUrl: profile.ownershipEvidenceUrl,
      ownershipReview: "pending_human_review",
      monthlyReach: {
        value: monthlyReach,
        provenance: monthlyReach === null ? "not_provided" : "publisher_reported",
        verification: "not_verified"
      },
      metricsEvidenceUrl: profile.metricsEvidenceUrl || null,
      metricsReview: hasMetricsEvidence ? "evidence_submitted_not_verified" : "not_provided"
    },
    controls: {
      publication: "publisher_confirmation_and_moderation_required",
      advertiserContact: "not_authorized",
      availabilityChanges: "publisher_confirmation_required",
      automatedOutreach: false,
      automatedPublication: false
    },
    marketplacePolicy: {
      freeMarketplace: true,
      directAgreementRequired: true,
      onlinePayments: false,
      commissions: false
    }
  };
}

export function serializeStructuredOpportunity(input = {}) {
  const opportunity = buildStructuredOpportunity(input);
  return opportunity ? JSON.stringify(opportunity, null, 2) : "";
}
