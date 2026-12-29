# Combined Ranking Quality and Exposure Audit

This offline helper combines graded relevance metrics with a position-weighted group exposure diagnostic on the same top-K ranking.

## What it reports
- Precision@K, Recall@K, nDCG@K and reciprocal rank from the frozen judgment set.
- Existing candidate-pool representation diagnostic.
- Logarithmically discounted exposure share, using weight 1/log2(rank+1), normalized by each group's eligible-pool share.

## Interpretation and limits
A position-weighted exposure gap is a review signal only. It is not proof of discrimination, not a legal fairness determination, and not a target to force equal representation across different inventory pools. Review relevance, eligibility, profile evidence, candidate-pool composition, group size, and the same query/cutoff before interpreting it. Never boost an irrelevant or hard-constraint-violating listing to equalize exposure.

The wrapper fails closed when a ranked candidate lacks a relevance judgment or eligible-pool group metadata. This is offline synthetic evaluation only; no production API, D1, outreach, personal data, or paid inference.

Run: `node --test tests/ranking-quality-audit.test.mjs`

Reference: exposure-based evaluation models the fact that higher ranking positions generally receive more attention. See the [Telecommunication Engineering Centre fairness standard](https://tec.gov.in/pdf/SDs/TEC%20Standard%20for%20fairness%20assessment%20and%20rating%20of%20AI%20systems%20Final%20v5%202023_07_04.pdf#page=27).
