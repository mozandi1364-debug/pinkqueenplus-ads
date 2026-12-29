import { evaluateRanking } from "./relevance-evaluation.mjs";
import { evaluateGroupExposure } from "./group-exposure-audit.mjs";

// Offline diagnostic: compare top-K position-weighted exposure with judged relevance utility.
export function evaluateRankingQualityAudit({ rankedIds = [], judgments = {}, candidates = [], options = {} } = {}) {
  const k = Number.isInteger(options.k) && options.k > 0 ? Math.min(options.k, 100) : 5;
  const relevance = evaluateRanking(rankedIds, judgments, { k, relevanceThreshold: options.relevanceThreshold ?? 2 });
  const exposure = evaluateGroupExposure(candidates, rankedIds, {
    k, minGroupSize: options.minGroupSize ?? 2,
    minRepresentationRatio: options.minRepresentationRatio ?? 0.5
  });
  const candidateById = new Map(candidates.map(candidate => [candidate.id, candidate.group]));
  for (const candidate of candidates) {
    if (!Object.hasOwn(judgments, candidate.id)) throw new Error("UNJUDGED_CANDIDATE_UTILITY:" + candidate.id);
  }
  const top = rankedIds.slice(0, k);
  const weights = top.map((_, index) => 1 / Math.log2(index + 2));
  const totalExposure = weights.reduce((sum, weight) => sum + weight, 0);
  const groupExposure = new Map();
  top.forEach((id, index) => {
    const group = candidateById.get(id);
    groupExposure.set(group, (groupExposure.get(group) || 0) + weights[index]);
  });
  const groupUtility = new Map();
  let totalUtility = 0;
  for (const candidate of candidates) {
    const utility = (2 ** judgments[candidate.id]) - 1;
    groupUtility.set(candidate.group, (groupUtility.get(candidate.group) || 0) + utility);
    totalUtility += utility;
  }
  const relevanceNormalizedExposure = exposure.groups.map(group => {
    const exposureShare = totalExposure ? (groupExposure.get(group.group) || 0) / totalExposure : 0;
    const utility = groupUtility.get(group.group) || 0;
    const utilityShare = totalUtility ? utility / totalUtility : 0;
    const ratio = utilityShare > 0 ? exposureShare / utilityShare : null;
    return {
      group: group.group, weightedExposureShare: exposureShare, judgedUtilityShare: utilityShare,
      exposureToUtilityRatio: ratio,
      reviewRecommended: ratio !== null && ratio < (options.minExposureToUtilityRatio ?? 0.5),
      interpretation: ratio === null ? "No positive judged utility in this group; ratio is undefined." : "Review exposure relative to judged utility; this is not proof of unfairness."
    };
  });
  return {
    k, relevance, exposure, relevanceNormalizedExposure,
    interpretation: "Exposure is compared with independently judged utility, not equal group representation. This diagnostic never changes rankings or relaxes advertiser constraints."
  };
}
