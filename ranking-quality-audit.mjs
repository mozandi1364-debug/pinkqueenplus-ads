// Combined offline ranking-quality and group-exposure audit.
// Group exposure uses logarithmic position discount; it is descriptive, not a parity mandate.
import { evaluateRanking } from "./relevance-evaluation.mjs";
import { evaluateGroupExposure } from "./group-exposure-audit.mjs";

export function evaluateRankingQualityAudit({ rankedIds = [], judgments = {}, candidates = [], options = {} } = {}) {
  const k = Number.isInteger(options.k) && options.k > 0 ? Math.min(options.k, 100) : 5;
  const relevance = evaluateRanking(rankedIds, judgments, { k, relevanceThreshold: options.relevanceThreshold ?? 2 });
  const exposure = evaluateGroupExposure(candidates, rankedIds, {
    k,
    minGroupSize: options.minGroupSize ?? 2,
    minRepresentationRatio: options.minRepresentationRatio ?? 0.5
  });
  const candidateById = new Map(candidates.map(candidate => [candidate.id, candidate.group]));
  const top = rankedIds.slice(0, k);
  const weights = top.map((_, index) => 1 / Math.log2(index + 2));
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const groupWeights = new Map();
  top.forEach((id, index) => {
    const group = candidateById.get(id);
    groupWeights.set(group, (groupWeights.get(group) || 0) + weights[index]);
  });
  const weightedExposure = exposure.groups.map(group => {
    const weightedShare = totalWeight ? (groupWeights.get(group.group) || 0) / totalWeight : 0;
    return {
      group: group.group,
      eligibleShare: group.eligibleShare,
      weightedExposureShare: weightedShare,
      normalizedWeightedExposure: group.eligibleShare ? weightedShare / group.eligibleShare : 0
    };
  });
  return {
    k,
    relevance,
    exposure,
    weightedExposure,
    interpretation: "Review relevance and exposure together. A gap is a diagnostic, not proof of unfairness and not permission to override advertiser constraints."
  };
}
