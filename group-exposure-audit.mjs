// Offline, descriptive audit of ranking exposure across publisher groups.
// This is a diagnostic, not a fairness certification or a target to equalize unlike markets.
export function evaluateGroupExposure(candidates = [], rankedIds = [], options = {}) {
  const k = Number.isInteger(options.k) && options.k > 0 ? Math.min(options.k, 100) : 5;
  const minGroupSize = Number.isInteger(options.minGroupSize) && options.minGroupSize > 0 ? options.minGroupSize : 2;
  const minRepresentationRatio = Number.isFinite(options.minRepresentationRatio) && options.minRepresentationRatio >= 0
    ? options.minRepresentationRatio : 0.5;
  if (!Array.isArray(candidates) || candidates.length === 0) throw new Error("CANDIDATES_REQUIRED");
  if (!Array.isArray(rankedIds) || rankedIds.some(id => typeof id !== "string" || !id.trim())) throw new TypeError("INVALID_RANKED_IDS");
  const byId = new Map();
  for (const candidate of candidates) {
    if (!candidate || typeof candidate.id !== "string" || !candidate.id.trim() ||
        typeof candidate.group !== "string" || !candidate.group.trim()) throw new Error("INVALID_CANDIDATE");
    if (byId.has(candidate.id)) throw new Error("DUPLICATE_CANDIDATE_ID");
    byId.set(candidate.id, candidate.group.trim());
  }
  if (new Set(rankedIds).size !== rankedIds.length) throw new Error("DUPLICATE_RANKED_ID");
  const top = rankedIds.slice(0, k);
  for (const id of top) if (!byId.has(id)) throw new Error("UNKNOWN_RANKED_ID:" + id);
  const total = candidates.length;
  const topCount = top.length;
  const groups = new Map();
  for (const group of byId.values()) groups.set(group, (groups.get(group) || 0) + 1);
  const selected = new Map();
  for (const id of top) {
    const group = byId.get(id);
    selected.set(group, (selected.get(group) || 0) + 1);
  }
  const results = [...groups.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([group, eligibleCount]) => {
    const selectedCount = selected.get(group) || 0;
    const eligibleShare = eligibleCount / total;
    const exposureShare = topCount ? selectedCount / topCount : 0;
    const representationRatio = eligibleShare ? exposureShare / eligibleShare : 0;
    return {
      group, eligibleCount, selectedCount, eligibleShare, exposureShare, representationRatio,
      reviewRecommended: eligibleCount >= minGroupSize && topCount > 0 && representationRatio < minRepresentationRatio
    };
  });
  return {
    k, candidateCount: total, rankedCount: topCount, groups: results,
    interpretation: "Descriptive exposure diagnostic only. Review eligibility, relevance labels, inventory mix, and evidence quality before drawing conclusions."
  };
}
