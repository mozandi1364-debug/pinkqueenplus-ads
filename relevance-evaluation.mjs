// Pure offline metrics for human-judged publisher-match evaluations.
// Relevance grades: 0=irrelevant, 1=weak/partial, 2=relevant, 3=strong.
export function evaluateRanking(rankedIds = [], judgments = {}, options = {}) {
  const k = Number.isInteger(options.k) && options.k > 0 ? Math.min(options.k, 100) : 5;
  const threshold = Number.isInteger(options.relevanceThreshold) ? options.relevanceThreshold : 2;
  if (threshold < 1 || threshold > 3) throw new RangeError("INVALID_RELEVANCE_THRESHOLD");
  if (!Array.isArray(rankedIds) || rankedIds.some(id => typeof id !== "string" || !id.trim())) throw new TypeError("INVALID_RANKED_IDS");
  if (new Set(rankedIds).size !== rankedIds.length) throw new Error("DUPLICATE_RANKED_ID");
  const entries = Object.entries(judgments);
  if (!entries.length) throw new Error("JUDGMENTS_REQUIRED");
  for (const [id, grade] of entries) if (!id.trim() || !Number.isInteger(grade) || grade < 0 || grade > 3) throw new Error("INVALID_RELEVANCE_JUDGMENT");
  const top = rankedIds.slice(0, k);
  for (const id of top) if (!Object.hasOwn(judgments, id)) throw new Error("UNJUDGED_RETRIEVED_ITEM:" + id);
  const relevantTotal = entries.filter(([, grade]) => grade >= threshold).length;
  const relevantTop = top.filter(id => judgments[id] >= threshold).length;
  const dcg = top.reduce((sum, id, index) => sum + ((2 ** judgments[id]) - 1) / Math.log2(index + 2), 0);
  const idealGrades = entries.map(([, grade]) => grade).sort((a,b) => b-a).slice(0,k);
  const idcg = idealGrades.reduce((sum, grade, index) => sum + ((2 ** grade) - 1) / Math.log2(index + 2), 0);
  const firstRelevantRank = top.findIndex(id => judgments[id] >= threshold);
  return {
    k, judgedRetrieved: top.length, relevantRetrieved: relevantTop, relevantInJudgedPool: relevantTotal,
    precisionAtK: relevantTop / k,
    recallAtK: relevantTotal ? relevantTop / relevantTotal : 0,
    ndcgAtK: idcg ? dcg / idcg : 0,
    reciprocalRankAtK: firstRelevantRank < 0 ? 0 : 1 / (firstRelevantRank + 1)
  };
}


// Measures whether results respect the advertiser's preferred content language.
// This is separate from semantic relevance: cross-language matches can be relevant
// without being in the requested language.
export function evaluateLanguagePreference(rankedIds = [], listingLanguages = {}, preferredLanguage, options = {}) {
  const k = Number.isInteger(options.k) && options.k > 0 ? Math.min(options.k, 100) : 5;
  if (typeof preferredLanguage !== "string" || !preferredLanguage.trim()) throw new Error("PREFERRED_LANGUAGE_REQUIRED");
  if (!Array.isArray(rankedIds) || rankedIds.some(id => typeof id !== "string" || !id.trim())) throw new TypeError("INVALID_RANKED_IDS");
  if (new Set(rankedIds).size !== rankedIds.length) throw new Error("DUPLICATE_RANKED_ID");
  const top = rankedIds.slice(0, k);
  for (const id of top) {
    if (!Object.hasOwn(listingLanguages, id) || typeof listingLanguages[id] !== "string" || !listingLanguages[id].trim()) {
      throw new Error("UNJUDGED_LANGUAGE:" + id);
    }
  }
  const preferred = top.filter(id => listingLanguages[id].trim().toLocaleLowerCase("en-US") === preferredLanguage.trim().toLocaleLowerCase("en-US")).length;
  return { k, judgedRetrieved: top.length, preferredLanguage: preferredLanguage.trim(), preferredLanguageCount: preferred, languagePreferenceRate: top.length ? preferred / top.length : 0 };
}
