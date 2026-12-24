// PinkQueenPlus outreach micro-agents.
// Deterministic and evidence-led: no scraping, external AI calls, or email dispatch.

const clean = v => typeof v === "string" ? v.trim() : "";
const safe = v => clean(v).replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, 500);
const arr = v => Array.isArray(v) ? v : [];
const norm = v => clean(v).toLowerCase();
const validHttpUrl = value => { try { const u = new URL(value); return u.protocol === "https:" || u.protocol === "http:"; } catch { return false; } };
const evidenceItems = (items, now = Date.now()) => arr(items).filter(x => x && typeof x === "object").map(x => {
  const sourceUrl = clean(x.sourceUrl || x.source_url);
  const observedAt = clean(x.observedAt || x.observed_at);
  const timestamp = Date.parse(observedAt);
  const ageDays = Number.isFinite(timestamp) ? Math.floor((now - timestamp) / 86400000) : null;
  return { claim: safe(x.claim), sourceUrl, observedAt, validSource: validHttpUrl(sourceUrl), fresh: ageDays !== null && ageDays >= 0 && ageDays <= 180, approvedForPersonalization: x.approvedForPersonalization === true || x.approved_for_personalization === true, ageDays };
}).filter(x => x.claim);

function detectScript(text) {
  const s = clean(text);
  const fa = (s.match(/[\u0600-\u06FF]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  if (fa >= 8 && fa > latin) return "fa";
  if (latin >= 12 && latin > fa) return "en";
  return null;
}

export function languageAgent(contact = {}) {
  const preferred = norm(contact.preferredLanguage || contact.preferred_language).split(/[-_]/)[0];
  const locale = norm(contact.websiteLocale || contact.website_locale).split(/[-_]/)[0];
  const script = detectScript(contact.verifiedWebsiteText || contact.verified_website_text);
  const selected = preferred || locale || script;
  if (!selected) return { agent: "language", status: "needs_review", language: null, confidence: 0, evidence: "no_reliable_language_signal", reason: "Do not infer language from a person's name or country." };
  if (!["en", "fa"].includes(selected)) return { agent: "language", status: "unsupported", language: selected, confidence: preferred ? 1 : 0.65, evidence: preferred ? "explicit_preference" : locale ? "website_locale" : "website_text_script", reason: "Human translation required; no fallback translation." };
  return { agent: "language", status: "ready", language: selected, confidence: preferred ? 1 : locale ? 0.85 : 0.7, evidence: preferred ? "explicit_preference" : locale ? "website_locale" : "verified_website_text_script" };
}

export function cultureContextAgent(contact = {}) {
  const evidence = evidenceItems(contact.culturalBusinessNotes || contact.cultural_business_notes);
  const supported = evidence.filter(x => x.validSource && x.fresh);
  return {
    agent: "culture_context",
    status: supported.length ? "evidence_found_review_required" : "neutral_default",
    communicationGuidance: supported.map(x => x.claim),
    evidence: supported,
    excludedEvidence: evidence.filter(x => !x.validSource || !x.fresh).map(x => ({ claim: x.claim, reason: !x.validSource ? "source_url_invalid" : "source_stale_or_date_invalid" })),
    rule: "Never infer culture, religion, ethnicity, politics, personality, or etiquette from nationality. Use sourced business-specific guidance only."
  };
}

export function localMarketAgent(contact = {}) {
  const evidence = evidenceItems(contact.localMarketEvidence || contact.local_market_evidence);
  const supported = evidence.filter(x => x.validSource && x.fresh);
  return {
    agent: "local_market",
    location: [safe(contact.city), safe(contact.region), safe(contact.countryCode || contact.country_code).toUpperCase()].filter(Boolean).join(", "),
    status: supported.length ? "evidence_found_review_required" : "insufficient_evidence",
    facts: supported,
    recommendation: supported.length ? "Use only facts directly relevant to this business; human-check before inclusion." : "Do not make local demand, market-size, or trend claims."
  };
}

const INDUSTRY_TERMS = [
  ["publishing", ["publisher", "publishing", "newsletter", "magazine", "media outlet"]],
  ["ecommerce", ["ecommerce", "e-commerce", "online store", "shop", "retail"]],
  ["software", ["software", "saas", "app", "technology", "developer"]],
  ["agency", ["agency", "marketing agency", "advertising agency", "creative studio"]],
  ["hospitality", ["hotel", "hospitality", "restaurant", "travel", "tourism"]],
  ["education", ["education", "school", "university", "course", "training"]],
  ["professional_services", ["consulting", "law firm", "accounting", "professional services"]]
];

export function industryRoleAgent(contact = {}) {
  const declared = safe(contact.industry);
  const description = safe(contact.businessDescription || contact.business_description);
  const sourceText = norm(declared + " " + description);
  const inferred = INDUSTRY_TERMS.filter(([, terms]) => terms.some(term => sourceText.includes(term))).map(([key]) => key);
  const unique = [...new Set(inferred)];
  const target = norm(contact.campaignTargetCategory || contact.campaign_target_category);
  const match = target && unique.length ? unique.some(x => target.includes(x) || x.includes(target)) : null;
  return {
    agent: "industry_role",
    declaredIndustry: declared || null,
    candidateIndustryTags: unique,
    businessDescription: description || null,
    campaignCategoryFit: match === null ? "unknown" : match ? "potential_match" : "no_obvious_match",
    confidence: declared ? "declared" : unique.length === 1 ? "low_inferred" : "unknown",
    rule: "Inferred tags are suggestions only; never present them as verified facts."
  };
}

export function ethicalPersuasionAgent(contact = {}, industry = {}) {
  const fit = industry.campaignCategoryFit || "unknown";
  const hasDeclaredNeed = Boolean(clean(contact.advertisingGoal || contact.advertising_goal));
  return {
    agent: "ethical_persuasion",
    relevance: fit === "potential_match" || hasDeclaredNeed ? "relevance_signal_present" : "not_established",
    valueFraming: "free_basic_listing_and_direct_partner_agreement",
    riskReduction: ["no guaranteed traffic or sales", "no required online payment through the marketplace"],
    callToAction: "optional_low_pressure_request_for_more_information",
    allowedPrinciples: ["clarity", "relevance", "transparency", "recipient_autonomy"],
    prohibited: ["false_urgency", "scarcity_pressure", "fear", "personality_targeting", "deceptive_social_proof"],
    confidence: fit === "potential_match" || hasDeclaredNeed ? "moderate" : "low"
  };
}
export function communicationStyleAgent(contact = {}) {
  const sample = safe(contact.publicBusinessCopy || contact.public_business_copy);
  if (!sample) return { agent: "communication_style", style: "concise_professional_neutral", confidence: 0.35, evidence: "no_sample", personalizationAllowed: false };
  const lower = sample.toLowerCase();
  const formal = ["dear ", "sincerely", "kind regards", "respectfully", "با احترام", "ارادتمند"].filter(x => lower.includes(x)).length;
  const warm = ["welcome", "we'd love", "we are happy", "hello", "خوش آمدید", "خوشحال"].filter(x => lower.includes(x)).length;
  const direct = ["get started", "request a quote", "contact sales", "شروع کنید", "درخواست"].filter(x => lower.includes(x)).length;
  const scores = [{ style: "formal_professional", score: formal }, { style: "warm_professional", score: warm }, { style: "direct_professional", score: direct }].sort((a,b) => b.score-a.score);
  if (!scores[0].score || scores[0].score === scores[1].score) return { agent: "communication_style", style: "concise_professional_neutral", confidence: 0.5, evidence: "ambiguous_public_copy", personalizationAllowed: false };
  return { agent: "communication_style", style: scores[0].style, confidence: Math.min(0.9, 0.55 + scores[0].score * 0.1), evidence: "observable_business_published_text", personalizationAllowed: true, noPersonalityInference: true };
}

export function copywriterAgent(contact = {}, analysis = {}) {
  const language = analysis.language?.language;
  const business = safe(contact.businessName || contact.business_name);
  const industry = safe(contact.industry);
  const website = safe(contact.website);
  const marketplaceUrl = safe(contact.marketplaceUrl || contact.marketplace_url);
  if (!business) return { agent: "copywriter", status: "blocked", reason: "business_name_required" };
  if (!["en", "fa"].includes(language) || analysis.language.status !== "ready") return { agent: "copywriter", status: "blocked", reason: "verified_supported_language_required" };
  const verifiedClaims = [
    ...(analysis.localMarket?.facts || []).map(x => x.claim),
    ...(analysis.culture?.communicationGuidance || [])
  ];
  const relevantClaim = [...(analysis.localMarket?.facts || []), ...(analysis.culture?.evidence || [])].find(x => x.approvedForPersonalization && x.claim.length <= 180)?.claim || "";
  const style = analysis.communication?.personalizationAllowed ? analysis.communication.style : "concise_professional_neutral";
  const subject = language === "fa" ? "معرفی PinkQueenPlus Ads و فرصت‌های تبلیغاتی" : "Introducing PinkQueenPlus Ads";
  const cta = language === "fa" ? (analysis.persuasion?.relevance === "relevance_signal_present" ? "اگر این موضوع با برنامه‌های تبلیغاتی شما هم‌خوان است، می‌توانیم یک معرفی کوتاه برای بررسی ارسال کنیم." : "در صورت تمایل، می‌توانیم اطلاعات کوتاهی برای بررسی بیشتر ارسال کنیم.") : (analysis.persuasion?.relevance === "relevance_signal_present" ? "If this aligns with your advertising plans, I can send a short overview for consideration." : "If you would like more information, I can send a short overview for consideration.");
  const greeting = language === "fa" ? (style === "formal_professional" ? "مدیریت محترم " + business + "،" : style === "warm_professional" ? "سلام به تیم " + business + "،" : "سلام،") : (style === "formal_professional" ? "Dear " + business + " team," : "Hello " + business + " team,");
  const body = language === "fa"
    ? `${greeting}\n\nمی‌خواهیم PinkQueenPlus Ads را به ${business} معرفی کنیم؛ بازارگاهی جهانی برای آشنایی کسب‌وکارها با ناشران و فرصت‌های تبلیغاتی. ثبت آگهی پایه رایگان است و شرایط هر همکاری مستقیماً بین دو طرف توافق می‌شود.${industry ? "\n\nحوزه فعالیت اعلام‌شده شما: " + industry + "." : ""}${relevantClaim ? "\n\nنکته مرتبط بر اساس منبع بررسی‌شده: " + relevantClaim : ""}${website ? "\n\nوب‌سایت معرفی‌شده: " + website : ""}${marketplaceUrl && validHttpUrl(marketplaceUrl) ? "\n\nاطلاعات بیشتر: " + marketplaceUrl : ""}\n\n${cta}\n\nهیچ میزان بازدید، فروش یا نتیجه تبلیغاتی تضمین نمی‌شود. اگر این معرفی برای شما مرتبط نیست یا مایل به دریافت پیام دیگری نیستید، لطفاً اطلاع دهید.\n\nبا احترام،\nPinkQueenPlus Ads`
    : `${greeting}\n\nI'd like to introduce PinkQueenPlus Ads to ${business}. It is a global marketplace where businesses can discover advertising opportunities with publishers. Basic listings are free, and collaboration terms are agreed directly between the parties.${industry ? "\n\nYour stated business area: " + industry + "." : ""}${relevantClaim ? "\n\nA relevant point from a reviewed source: " + relevantClaim : ""}${website ? "\n\nBusiness website provided: " + website : ""}${marketplaceUrl && validHttpUrl(marketplaceUrl) ? "\n\nLearn more: " + marketplaceUrl : ""}\n\n${cta}\n\nWe do not guarantee traffic, sales, or campaign results. If this is not relevant or you prefer no further messages, please let us know.\n\nRegards,\nPinkQueenPlus Ads`;
  return { agent: "copywriter", status: "drafted", language, style, subject, body, claimsUsed: [industry, relevantClaim].filter(Boolean), evidenceUsed: verifiedClaims.length > 0 };
}

export function qualityGate(contact = {}, analysis = {}, draft = {}) {
  const blockers = [];
  const permission = clean(contact.permissionBasis || contact.permission_basis || "unknown");
  const suppression = clean(contact.suppressionStatus || contact.suppression_status || "clear");
  const jurisdiction = clean(contact.jurisdictionReview || contact.jurisdiction_review);
  const permissionEvidence = clean(contact.permissionEvidence || contact.permission_evidence);
  const permissionCleared = ["explicit_opt_in", "existing_relationship"].includes(permission) || (permission === "legitimate_interest_review_required" && jurisdiction === "cleared" && permissionEvidence.length >= 12);
  if (!permissionCleared) blockers.push("permission_basis_not_cleared");
  if (suppression !== "clear") blockers.push("contact_suppressed");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(contact.email))) blockers.push("valid_email_required");
  if (analysis.language?.status !== "ready") blockers.push("language_not_verified_or_unsupported");
  if (analysis.industry?.confidence === "unknown") blockers.push("business_relevance_unknown");
  if (draft.status !== "drafted" || !draft.body || !draft.subject) blockers.push("draft_unavailable");
  if (contact.senderIdentityVerified !== true && contact.sender_identity_verified !== true) blockers.push("sender_identity_not_verified");
  if (contact.jurisdictionReview !== "cleared" && contact.jurisdiction_review !== "cleared") blockers.push("jurisdiction_review_required");
  return {
    agent: "quality_gate",
    status: blockers.length ? "blocked_or_human_review" : "eligible_for_human_approval",
    blockers,
    maySendAutomatically: false,
    humanApprovalRequired: true,
    note: "Passing this gate never triggers dispatch; a human must approve the exact recipient and message."
  };
}

export function runOutreachSpecialists(contact = {}) {
  const analysis = {
    language: languageAgent(contact),
    culture: cultureContextAgent(contact),
    localMarket: localMarketAgent(contact),
    industry: industryRoleAgent(contact),
    communication: communicationStyleAgent(contact)
  };
  analysis.persuasion = ethicalPersuasionAgent(contact, analysis.industry);
  const draft = copywriterAgent(contact, analysis);
  const quality = qualityGate(contact, analysis, draft);
  return { analysis, draft, quality, dispatch: "disabled_human_approval_required" };
}
