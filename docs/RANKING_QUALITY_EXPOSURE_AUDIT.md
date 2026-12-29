# Relevance-Normalized Exposure Audit

The combined audit compares position-weighted exposure with independently judged relevance utility for each publisher group.

## Why this matters
Equal group counts or equal exposure are not inherently fair. Groups can have different eligible-pool sizes and relevance to a campaign. Exposure should be interpreted relative to judged utility, not treated as an equal-share quota. This follows fair-ranking research on position bias and exposure proportional to relevance:
- Singh & Joachims, *Fairness of Exposure in Rankings*: https://www.cs.cornell.edu/people/tj/publications/singh_joachims_18a.pdf
- *Fairness in rankings and recommendations: an overview*: https://link.springer.com/article/10.1007/s00778-021-00697-y

## Metric
- Position-weighted exposure share uses 1/log2(rank+1) over top-K.
- Judged utility uses gain 2^grade - 1 for grades 0–3, summed across the frozen eligible candidate pool.
- Exposure-to-utility ratio = weighted exposure share / judged utility share.

A ratio below 1 means exposure share is below judged-utility share in this evaluation. It is a review signal only, not proof of unfairness. The metric does not mandate parity, alter ranking scores, relax advertiser hard constraints, or boost irrelevant listings.

## Fail-closed requirements
Every candidate in the eligible pool must have an independent relevance judgment. A missing judgment stops the group utility comparison. If a group has zero positive judged utility, its ratio is null (undefined), not zero. Candidate pool, judgments and ranking must refer to the same frozen evaluation case.

Synthetic tests validate calculation plumbing only. This is not a production fairness assessment, legal certification, or proof of marketplace outcomes. Real evaluation requires independent human judgments, adequate samples, and review of evidence quality and eligibility.
