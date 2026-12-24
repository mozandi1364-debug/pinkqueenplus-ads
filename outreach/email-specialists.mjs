// Deterministic, evidence-first outreach specialists.
// Pure functions only: no network, scraping, AI provider, or email dispatch.

const clean = value => typeof value === "string" ? value.trim() : "";
const list = value => Array.isArray(value) ? value.map(clean).filter(Boolean) : [];
const safe = value => clean(value).slice(0, 500);

export function languageAgent(contact = {}) {
  const preferred = clean(contact.preferredLanguage || contact.preferred_language).toLowerCase();
  const siteLocale = clean(contact.websiteLocale || contact.website_locale).toLowerCase();
  const supported = new Set(["en", "fa"]);
  const candidate = (preferred || siteLocale).split(/[-_]/)[0];
  if (supported.has(candidate)) {
    return { agent: "language", language: candidate, confidence: preferred ? "high" : "medium", evidence: preferred ? "explicit_preference" : "website_locale", needsHumanReview: false };
  }
  return { agent: "language", language: "en", confidence: "low", evidence: candidate ? "unsupported_or_ambiguous_locale" : "no_language_signal", needsHumanReview: true };
}

export function cultureContextAgent(contact = {}) {
  const context = list(contact.verifiedBusinessContext || contact.verified_business_context);
  return {
    agent: "culture_context",
    style: "polite_professional_neutral",
    verifiedContext: context,
    countryCode: safe(contact.countryCode || contact.country_code).toUpperCase(),
    evidence: context.length ? "user_or_business_supplied_context" : "no_local_cultural_claims",
    needsHumanReview: true,
    safeguards: ["no_country_stereotypes", "no_sensitive_trait_inference", "human_local_review_before_send"]
  };
}

export function localMarketAgent(contact = {}) {
  const facts = list(contact.verifiedLocalMarketFacts || contact.verified_local_market_facts);
  return {
    agent: "local_market",
    location: [safe(contact.city), safe(contact.region), safe(contact.countryCode || contact.country_code)].filter(Boolean).join(", "),
    verifiedFacts: facts,
    conclusion: facts.length ? "evidence_available_for_human_review" : "insufficient_evidence_no_market_claim",
    needsHumanReview: true
  };
}

export function industryRoleAgent(contact = {}) {
  const industry = safe(contact.industry);
  const role = safe(contact.businessRole || contact.business_role);
  const description = safe(contact.businessDescription || contact.business_description);
  const hasEvidence = Boolean(industry || role || description);
  return { agent: "industry_role", industry, businessRole: role, description, evidence: hasEvidence ? "business_supplied_or_verified" : "missing", fit: hasEvidence ? "review_relevance_before_drafting" : "unknown", needsHumanReview: !hasEvidence };
}

export function communicationStyleAgent(contact = {}) {
  const sample = safe(contact.publicBusinessCopy || contact.public_business_copy).toLowerCase();
  let style = "concise_professional";
  let evidence = "default_no_sample";
  if (sample) {
    const formalSignals = ["dear ", "sincerely", "kind regards", "respectfully"];
    const warmSignals = ["hello", "welcome", "we'd love", "we are happy"];
    if (formalSignals.some(x => sample.includes(x))) { style = "formal_professional"; evidence = "observable_business_copy"; }
    else if (warmSignals.some(x => sample.includes(x))) { style = "warm_professional"; evidence = "observable_business_copy"; }
  }
  return { agent: "communication_style", style, evidence, basis: "observable_business_published_text_only", no_personality_inference: true };
}

export function copywriterAgent(contact = {}, analysis = {}) {
  const lang = analysis.language?.language || "en";
  const business = safe(contact.businessName || contact.business_name);
  const industry = safe(contact.industry);
  const website = safe(contact.website);\n  const marketplaceUrl = safe(contact.marketplaceUrl || contact.marketplace_url);
  if (!business) return { agent: "copywriter", status: "blocked", reason: "business_name_required" };
  if (!["en", "fa"].includes(lang)) return { agent: "copywriter", status: "blocked", reason: "human_translation_required" };
  const subject = lang === "fa" ? "دعوت به معرفی فرصت تبلیغاتی کسب‌وکار شما" : "An invitation to explore advertising opportunities";
  const body = lang === "fa"
    ? `سلام،\n\nبا توجه به اطلاعات معرفی‌شده درباره ${business}${industry ? " در حوزه " + industry : ""}، خواستیم PinkQueenPlus Ads را معرفی کنیم؛ یک بازارگاه جهانی برای آشنایی کسب‌وکارها با ناشران و فرصت‌های تبلیغاتی. ثبت آگهی پایه رایگان است و شرایط هر همکاری مستقیماً بین دو طرف توافق می‌شود.\n\nاگر این موضوع برای شما مرتبط است، می‌توانید درباره PinkQueenPlus Ads اطلاعات بیشتری کسب کنید${marketplaceUrl ? " و جزئیات را در " + marketplaceUrl + " ببینید" : ""}. هیچ نتیجه یا میزان بازدهی تضمین‌شده‌ای وعده داده نمی‌شود.\n\nاگر تمایلی به دریافت پیام دیگری ندارید، کافی است اطلاع دهید.\n\nبا احترام،\nPinkQueenPlus Ads`
    : `Hello,\n\nBased on the public business information available for ${business}${industry ? " in " + industry : ""}, I wanted to introduce PinkQueenPlus Ads, a global marketplace where businesses can discover advertising opportunities with publishers. Basic listings are free, and any collaboration terms are agreed directly between the parties.\n\nIf this is relevant, you can learn more about PinkQueenPlus Ads${marketplaceUrl ? " at " + marketplaceUrl : ""}. We do not promise traffic, rankings, or campaign results.\n\nIf you prefer not to receive further messages, just let us know.\n\nRegards,\nPinkQueenPlus Ads`;
  return { agent: "copywriter", status: "drafted", language: lang, subject, body, personalizationEvidence: [business, industry, website].filter(Boolean) };
}

export function qualityGate(contact = {}, analysis = {}, draft = {}) {
  const blockers = [];
  const permission = clean(contact.permissionBasis || contact.permission_basis || "unknown");
  const suppression = clean(contact.suppressionStatus || contact.suppression_status || "clear");
  if (!["explicit_opt_in", "existing_relationship"].includes(permission)) blockers.push("permission_basis_not_cleared");
  if (suppression !== "clear") blockers.push("contact_suppressed");
  if (!contact.email || !String(contact.email).includes("@")) blockers.push("valid_email_required");
  if (analysis.language?.needsHumanReview) blockers.push("language_review_required");
  if (analysis.culture?.needsHumanReview || analysis.localMarket?.needsHumanReview || analysis.industry?.needsHumanReview) blockers.push("context_review_required");
  if (draft.status !== "drafted") blockers.push("draft_not_available");
  if (!draft.body || !draft.subject) blockers.push("draft_content_missing");
  return { agent: "quality_gate", status: blockers.length ? "blocked_or_review" : "passed_to_human_approval_only", blockers, maySendAutomatically: false, humanApprovalRequired: true };
}

export function runOutreachSpecialists(contact = {}) {
  const language = languageAgent(contact);
  const culture = cultureContextAgent(contact);
  const localMarket = localMarketAgent(contact);
  const industry = industryRoleAgent(contact);
  const communication = communicationStyleAgent(contact);
  const analysis = { language, culture, localMarket, industry, communication };
  const draft = copywriterAgent(contact, analysis);
  const quality = qualityGate(contact, analysis, draft);
  return { analysis, draft, quality, dispatch: "disabled_human_approval_required" };
}
