# Group Exposure Audit (Offline)

This module adds a descriptive fairness diagnostic for ranking evaluations. It compares each publisher group’s share of the eligible candidate pool with its share of the top-K results.

## Interpretation
- A representation ratio of 1 means top-K exposure equals the group's share of eligible candidates.
- A low ratio is a review signal, not proof of discrimination.
- The diagnostic never changes rankings, boosts or suppresses groups, or relaxes advertiser hard constraints.
- Always inspect relevance grades, hard-constraint eligibility, evidence quality, sample size, inventory availability, and language/market composition before interpreting a gap.
- Small groups are not flagged by default; the minimum group size is configurable.
- This is offline synthetic-fixture tooling. It is not a measurement of live user outcomes, a legal fairness assessment, or a certification.

## Zero-cost and privacy
Pure local JavaScript; no network, AI inference, production D1 writes, personal data, outreach, or paid service.

## Run
`node --test tests/group-exposure-audit.test.mjs`

