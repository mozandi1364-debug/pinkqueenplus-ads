# Human Match Review Packet — operational template

Status: specification only. No real publisher or advertiser records are included.

## Purpose
Create a reproducible, blinded human-review packet before comparing rules-only and semantic matching. Reviewers assess the same frozen campaign brief and candidate snapshot without seeing ranking method, score, or position. This is necessary because ranking metrics depend on judgments and an incomplete or biased judgment pool can distort comparisons. See the retrieval-evaluation discussion of pooling and human judgments: https://pmc.ncbi.nlm.nih.gov/articles/PMC8264272/ and the warning against treating LLM-generated labels as human ground truth: https://pmc.ncbi.nlm.nih.gov/articles/PMC11984504/.

## Files and separation
1. **Review packet**: conforms to `schemas/human-match-review-packet.schema.json`. Contains one bounded brief, explicit hard constraints, frozen candidate summaries and evidence status. It must not contain ranking position, model name, semantic score, owner account ID, contact details, private notes, or private advertiser data.
2. **Reviewer judgments**: kept privately outside the public repository. One file per reviewer; use a random reviewer token, not a name or email. Record candidate ID, grade (0–3), evidence sufficiency, any hard-constraint violation, reason code, and review timestamp.
3. **Adjudication**: a separate human-reviewed file preserving both original grades, final grade, adjudicator token, and reason for resolution.
4. **Ranking outputs**: generated only after judgments are frozen. Store rules-only and semantic-plus-rules rankings against the same case ID and snapshot hash.

## Reviewer rubric
- **0 — Not relevant**: conflicts with campaign intent or offers no meaningful fit.
- **1 — Weak/uncertain**: topical overlap, but an important fit element is missing or unclear.
- **2 — Relevant**: credible fit and no explicit hard-constraint violation.
- **3 — Strong**: clear fit across intent, audience/context and requested channel, supported by adequate evidence.
- **Needs more evidence** is a separate evidence state, not a substitute relevance grade.
- Any hard-constraint violation means the candidate is ineligible regardless of relevance grade.

## Blinding and quality controls
- Randomize candidate order independently for each reviewer; retain the randomization seed privately.
- Hide ranking positions, model scores, model/provider labels and other reviewers' grades.
- Use two independent reviewers where practical; adjudicate disagreements with a third human.
- Freeze the candidate snapshot and judgments before calculating metrics.
- Report reviewer agreement and unjudged coverage; do not silently treat missing grades as irrelevant.
- Never ask the AI ranker being evaluated to generate ground-truth labels.

## Privacy and evidence controls
- Use only publisher profiles that have explicitly opted in and passed moderation for any real-world evaluation.
- Use opaque candidate IDs. Exclude names of individual contacts, email addresses, phone numbers, exact personal locations, private account identifiers and sensitive personal attributes.
- Evidence status must distinguish publisher-declared from independently verified claims.
- The snapshot hash is SHA-256 of the canonicalized packet with the `snapshot_sha256` property omitted; this avoids a self-referential digest. Do not include reviewer files in the hash. Use `node scripts/validate-human-match-review-packet.mjs <packet.json>` to validate a local packet.
- Keep real review packets and judgments private. The public schema and blank template contain no real inventory.

## Release gate
No production ranking change based on synthetic fixtures. A human owner must review the frozen cases, hard-constraint leakage, false positives/negatives, evidence sufficiency, subgroup sample sizes and reviewer disagreement. This process is offline and read-only; it does not create listings, contact publishers, write production data or deploy a model.
