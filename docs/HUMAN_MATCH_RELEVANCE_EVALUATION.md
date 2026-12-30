# Human relevance evaluation protocol for PinkQueenPlus Ads

Status: offline evaluation design; no real user, publisher or advertiser records are included.

## Why human judgments are required

Ranking metrics require a fixed query set, a defined candidate pool and relevance judgments. Do not let the same AI model being evaluated generate the ground-truth labels. Human reviewers should judge the match against the advertiser's stated brief and the publisher's documented, approved profile. See the NIST discussion of relevance judgments and LLM-generated truth data: https://pmc.ncbi.nlm.nih.gov/articles/PMC11984504/

## Unit of evaluation

One evaluation case is a campaign brief paired with a frozen, versioned candidate-publisher snapshot. Keep the query, hard constraints, candidate IDs, ranking method/version and judgment rubric fixed for comparisons. Candidate records must be synthetic until real publishers have explicitly opted in and their inventory is approved.

## Human rubric

- **0 — Not relevant:** conflicts with the campaign intent or offers no meaningful fit.
- **1 — Weak/uncertain:** topical overlap exists, but an important fit element is missing or unclear.
- **2 — Relevant:** credible fit with the brief; no hard constraint is violated.
- **3 — Strong:** clear fit across intent, audience/context and requested channel, with adequate evidence.

A hard-constraint violation is always ineligible, regardless of topical relevance or semantic score. Mark evidence insufficiency separately as needs_more_evidence; do not force it into grade 1 or 2. Unreviewed candidates remain unjudged, not irrelevant.

## Review process

1. Give reviewers the brief, public/approved profile facts and evidence provenance; hide model scores and rank positions.
2. Have two reviewers independently grade the same evaluation pool where practical.
3. Record disagreements and resolve them through a third human review; preserve the original labels and adjudication reason.
4. Freeze the adjudicated judgment set before comparing ranking versions.
5. Keep reviewer identity and private notes out of public repository artifacts. Never publish personal contact details or private advertiser briefs.

## Metrics

The offline helper relevance-evaluation.mjs computes:

- Precision@5: share of the first five slots judged relevant or strong (grades 2–3); missing slots count as non-relevant.
- Recall@5: relevant results in the first five divided by all relevant candidates in the fully judged candidate pool.
- nDCG@5: ranking quality using graded relevance 0–3.
- Reciprocal rank@5: reciprocal position of the first relevant result.

The helper fails closed if any returned top-k candidate lacks a judgment. Do not calculate recall from a partially judged pool. Do not compare scores across different candidate snapshots or different relevance thresholds without stating the change.

## Comparison plan and release gate

Compare structured rules-only ranking with semantic-plus-rules ranking on the same frozen cases and the same hard filters. Report per-case and aggregate metrics, hard-constraint violations, empty-result behavior, unjudged coverage, and reviewer agreement. Include language/country/channel variations and briefs with no eligible inventory.

Do not claim a model improvement from the current tiny synthetic fixture. Before any production rollout, require a sufficiently broad human-reviewed set, zero hard-constraint leakage, no unauthorized/private listing exposure, and documented review of false positives and false negatives. The first release decision must be a human decision; the evaluation is read-only and does not auto-promote a ranking model.

## Privacy and cost

No production D1 writes, no external outreach, no contact harvesting, no paid or metered AI inference, and no public real-user data. Synthetic fixtures are test data only and must never appear as marketplace inventory.

## Multilingual and cross-country evaluation

The synthetic regression suite covers five explicit country/language pairs: Germany/German, Iran/Persian, China/Chinese, Vietnam/Vietnamese, and Singapore/English. These are test scenarios, not real publisher records. For each pair, the selected country and language must be exact hard constraints; a candidate with a mismatched country or language is excluded regardless of semantic similarity.

When an advertiser leaves language unspecified, a cross-language candidate may remain eligible if it satisfies the other explicit hard constraints. In that case, semantic relevance and language preference must be reported separately. The offline helper now calculates Language Preference Rate (LPR) over retrieved results and fails closed if a returned listing has no language evidence. LPR is not a relevance score and must not be used to suppress cross-language results unless the advertiser actually selected a language constraint.

This separation follows recent multilingual retrieval evaluation research, which distinguishes semantic relevance from query-language preference rather than collapsing them into one score: https://arxiv.org/abs/2605.07249 and https://aclanthology.org/2025.findings-emnlp.612/. Our small synthetic suite is a regression check only, not a statistically representative multilingual benchmark.
