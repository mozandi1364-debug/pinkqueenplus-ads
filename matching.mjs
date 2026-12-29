const normalize = value => String(value ?? "").trim().toLocaleLowerCase("en-US");
const number = value => Number.isSafeInteger(Number(value)) && Number(value) >= 0 ? Number(value) : 0;

export const DISALLOWED_AUDIENCE_TERMS = new Set([
  "race", "ethnicity", "ethnic", "religion", "religious", "sex", "sexual", "sexuality",
  "sexual-orientation", "gender", "men", "women", "male", "female", "health",
  "medical", "disability", "disabled", "politics", "political", "union",
  "criminal", "age", "children", "minors", "underage",
  "frau", "frauen", "mann", "männer", "maenner", "geschlecht", "weiblich", "männlich",
  "religionen", "religiös", "gesundheit", "medizin", "behinderung", "behindert", "politik",
  "politisch", "gewerkschaft", "kriminell", "alter", "kinder", "minderjährige", "rasse",
  "ethnizität", "ethnisch", "نژاد", "قومیت", "قوم", "دین", "مذهب", "مذهبی", "جنسیت",
  "زن", "زنان", "مرد", "مردان", "سلامت", "پزشکی", "بیماری", "معلولیت", "معلول",
  "سیاست", "سیاسی", "اتحادیه", "جرم", "سن", "کودک", "کودکان", "نوجوان", "نوجوانان",
  "گرایش", "جنسی", "جنس", "زنانه", "مردانه"
]);

export function validateMatchCriteria(input = {}) {
  input = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const clean = (value, max = 100) => typeof value === "string" && value.trim().length <= max ? value.trim() : "";
  const category = clean(input.category, 80);
  const country = clean(input.country, 80);
  const language = clean(input.language, 40);
  const mediaFormat = clean(input.mediaFormat, 80);
  const audienceKeywords = Array.isArray(input.audienceKeywords)
    ? input.audienceKeywords.slice(0, 8).map(value => clean(value, 40)).filter(Boolean)
    : [];
  const rawReach = input.minMonthlyReach;
  const minMonthlyReach = rawReach === undefined || rawReach === null || rawReach === "" ? 0 : Number(rawReach);
  if (!Number.isSafeInteger(minMonthlyReach) || minMonthlyReach < 0 || minMonthlyReach > 1000000000) return { ok: false, error: "INVALID_MINIMUM_REACH" };
  if (!category && !country && !language && !mediaFormat && !audienceKeywords.length && !minMonthlyReach) {
    return { ok: false, error: "MATCH_CRITERIA_REQUIRED" };
  }
  const sensitiveTerm = audienceKeywords.find(value => normalize(value).split(/[^\p{L}\p{N}]+/u).some(term => DISALLOWED_AUDIENCE_TERMS.has(term)));
  if (sensitiveTerm) return { ok: false, error: "SENSITIVE_TARGETING_NOT_SUPPORTED" };
  return { ok: true, criteria: { category, country, language, mediaFormat, audienceKeywords, minMonthlyReach } };
}


// Explicit advertiser selections are hard constraints. Semantic similarity must never
// promote a listing that violates a selected category, country, language, format or reach floor.
export function matchesHardConstraints(listing = {}, criteria = {}) {
  const equals = (left, right) => normalize(left) === normalize(right);
  if (criteria.category && !equals(listing.category, criteria.category)) return false;
  if (criteria.country && !equals(listing.country, criteria.country)) return false;
  if (criteria.language && !equals(listing.language, criteria.language)) return false;
  if (criteria.mediaFormat && !equals(listing.media_format, criteria.mediaFormat)) return false;
  if (criteria.minMonthlyReach > 0 && number(listing.monthly_reach) < criteria.minMonthlyReach) return false;
  return true;
}

export function scorePublisherMatch(listing, criteria) {
  const factors = [];
  const add = (name, weight, applicable, matched, detail) => {
    if (applicable) factors.push({ factor: name, weight, matched: typeof matched === "number" ? matched : !!matched, detail });
  };
  const category = normalize(listing.category);
  const country = normalize(listing.country);
  const language = normalize(listing.language);
  const format = normalize(listing.media_format);
  const title = normalize(listing.title);
  const description = normalize(listing.description);
  const audience = normalize(listing.audience_description);
  const reach = number(listing.monthly_reach);

  if (criteria.category) add("category", 30, true, category === normalize(criteria.category), category === normalize(criteria.category) ? "exact_category_match" : "category_mismatch");
  if (criteria.country) add("country", 20, true, country === normalize(criteria.country), country === normalize(criteria.country) ? "exact_country_match" : "country_mismatch");
  if (criteria.language) add("language", 15, true, language === normalize(criteria.language), language === normalize(criteria.language) ? "exact_language_match" : "language_mismatch");
  if (criteria.mediaFormat) add("media_format", 15, true, format === normalize(criteria.mediaFormat), format === normalize(criteria.mediaFormat) ? "exact_format_match" : "format_mismatch");
  if (criteria.audienceKeywords.length) {
    const matches = criteria.audienceKeywords.filter(keyword => {
      const term = normalize(keyword);
      return title.includes(term) || description.includes(term) || audience.includes(term);
    });
    add("contextual_audience", 15, true, matches.length / criteria.audienceKeywords.length, matches.length ? "contextual_keywords_matched" : "no_contextual_keyword_match");
    factors[factors.length - 1].matchedKeywords = matches;
  }
  if (criteria.minMonthlyReach > 0) {
    const ratio = Math.min(1, reach / criteria.minMonthlyReach);
    add("reach_fit", 5, true, ratio, reach >= criteria.minMonthlyReach ? "reach_target_met" : reach ? "reach_below_target" : "reach_not_declared");
  }

  const applicableWeight = factors.reduce((sum, factor) => sum + factor.weight, 0);
  const earned = factors.reduce((sum, factor) => sum + factor.weight * (typeof factor.matched === "number" ? factor.matched : factor.matched ? 1 : 0), 0);
  const score = applicableWeight ? Math.round((earned / applicableWeight) * 100) : 0;
  return {
    score,
    matchedFactors: factors.filter(factor => factor.matched === true || (typeof factor.matched === "number" && factor.matched > 0)).map(factor => factor.factor),
    factors,
    monthlyReach: reach,
    metricsStatus: listing.metrics_status || "not_declared"
  };
}

const safeSemanticText = value => String(value ?? "")
  .normalize("NFKC")
  .split(/([^\p{L}\p{N}]+)/u)
  .filter(part => !DISALLOWED_AUDIENCE_TERMS.has(normalize(part)))
  .join(" ")
  .replace(/\s+/g, " ")
  .trim()
  .slice(0, 900);

export function semanticQueryText(criteria = {}) {
  const parts = [
    criteria.category && "category " + criteria.category,
    criteria.country && "country " + criteria.country,
    criteria.language && "language " + criteria.language,
    criteria.mediaFormat && "media format " + criteria.mediaFormat,
    ...(Array.isArray(criteria.audienceKeywords) ? criteria.audienceKeywords : [])
  ].filter(Boolean).map(safeSemanticText).filter(Boolean);
  return "task: search result | query: " + parts.join(" ");
}

export function semanticTextForListing(listing = {}) {
  const title = safeSemanticText(listing.title) || "none";
  const parts = [
    listing.category && "category " + listing.category,
    listing.country && "country " + listing.country,
    listing.media_format && "media format " + listing.media_format,
    listing.language && "language " + listing.language,
    listing.description
  ].filter(Boolean).map(safeSemanticText).filter(Boolean);
  return ("title: " + title + " | text: " + parts.join(" ")).slice(0, 700);
}

export function cosineSimilarity(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length === 0 || left.length !== right.length) return 0;
  let dot = 0, leftNorm = 0, rightNorm = 0;
  for (let i = 0; i < left.length; i++) {
    const a = Number(left[i]), b = Number(right[i]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    dot += a * b;
    leftNorm += a * a;
    rightNorm += b * b;
  }
  if (!leftNorm || !rightNorm) return 0;
  return Math.max(-1, Math.min(1, dot / Math.sqrt(leftNorm * rightNorm)));
}

export function combineSemanticMatch(ruleScore, similarity) {
  const semanticScore = Math.round(Math.max(0, Math.min(1, similarity)) * 100);
  const rules = Math.max(0, Math.min(100, Number(ruleScore) || 0));
  return {
    semanticScore,
    matchScore: Math.round(semanticScore * 0.6 + rules * 0.4)
  };
}
