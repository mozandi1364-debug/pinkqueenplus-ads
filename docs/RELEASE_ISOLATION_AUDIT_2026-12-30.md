# Release Isolation Audit — 2026-12-30

**Branch reviewed:** `feature/ai-campaign-brief-matching-20261229`  
**Comparison:** `main...feature/ai-campaign-brief-matching-20261229`  
**Observed comparison:** 115 commits ahead, 0 behind; 48 changed files.  
**Disposition:** research/release-planning only. No PR opened, no merge, no deployment, no D1 migration applied.

## Executive decision

Do not merge the 115-commit feature branch as one unit. The branch contains several independently testable product and research areas, but also shared Worker and route changes. A passing branch CI run does not establish production database compatibility, Pages availability, real inventory quality, or end-to-end live behavior.

Recommended release approach: create small, independently reviewed release slices from the current `main` commit, preserving dependencies and rerunning CI on each slice. Keep the existing feature branch intact as the source/reference branch. Do not mark any PR ready for review without checking repository automation triggers first.

## Change groups and release boundaries

| Group | Files / scope | Release assessment |
|---|---|---|
| Campaign brief matching | `matching-brief.mjs`, `matching/index.html`, `matching.mjs`, portions of `worker.js`, matching tests | Candidate for a focused release slice only after a Worker + Pages compatibility review. Depends on existing semantic preview and its existing budget/rate controls. |
| Hard matching constraints | SQL filter helper and ordinary/semantic preview query changes in `worker.js`, `matching.mjs`, matching evaluation tests | High-value correctness fix. Must be released together with both endpoint changes and tests; never ship UI/helper without server-side filtering. |
| Publisher Coach / Advertiser Planner | `publisher-coach/`, `advertiser-planner/`, their pure JS modules and tests | Most separable UI slice. Local deterministic tools; no API, persistence, contact or payment behavior. Confirm generated static routes and noindex behavior before release. |
| Structured opportunity eligibility | `publisher-opportunity.mjs`, `opportunity-fit.mjs`, coach UI and tests | Not production-ready as an enforcement mechanism. `evaluateOpportunityEligibility()` is not wired into the live listing/matching query. Do not describe it as a live marketplace gate. |
| Publisher availability lifecycle | SQL migration, `worker.js` availability endpoint and public listing/matching filters, publisher UI, reminder helper and tests | Database-coupled and high-impact. Requires a separate staging D1 migration and end-to-end test before any production rollout. |
| Offline evaluation and review tooling | relevance, multilingual and group exposure audits; review packet schema, validator, CLI and tests | Research/tooling only. Does not improve production ranking until there are representative, consented, human-reviewed judgments. Keep reviewer packets and judgments private. |
| CI/build integration | `.github/workflows/ci.yml`, new branch-scoped test workflow, `scripts/build-pages.mjs` | Review workflow permissions, triggers and artifact behavior independently. The branch-scoped workflow is not a production deploy workflow. |
| Documentation | strategy, coach, matching, relevance, review and audit documents | Useful reference material, but should not be mistaken for shipped functionality. |

## Critical migration impact

The new migration adds three availability columns and an index. Existing rows receive `availability_status='unconfirmed'` by default. The updated public listing browse, listing detail, ordinary matching and semantic matching queries require explicit confirmed availability with a future expiry.

Consequences:
- Applying this migration without a publisher re-confirmation plan will make existing listings disappear from public browse and both matching previews.
- This is fail-closed and avoids silently claiming old listings are currently available, but it is a visible marketplace behavior change.
- Do not backfill old rows to `confirmed` automatically. That would create unverified availability claims.
- Before a production migration, test against a separate staging D1 database, record the exact database ID/environment, inspect pending migration names, apply only the intended migration, and verify existing listing counts/statuses before and after.
- A production rollout needs a publisher-facing reconfirmation path and a communication plan that does not send messages without explicit authorization.

Cloudflare's current D1 guidance distinguishes local and remote migration state, records applied migration names, and recommends testing against a separate staging database before production. See:
- https://developers.cloudflare.com/d1/reference/migrations/
- https://developers.cloudflare.com/d1/configuration/environments/
- https://developers.cloudflare.com/api/tooling/d1/migrations/apply/

No migration was applied as part of this audit.

## Matching release gates

1. Preserve all existing advertiser/both-role authorization and request rate limits.
2. Keep selected country, language, category, media format and minimum declared reach as hard filters before candidate limiting and ranking.
3. Re-check the constraints in application code; semantic similarity must never reintroduce a filtered-out candidate.
4. Keep public eligibility requirements (active, ownership verified, and—if the availability migration is released—confirmed and unexpired).
5. Confirm the semantic endpoint's existing Workers AI budget/fallback behavior; do not add a new paid or metered provider.
6. Verify empty inventory is represented honestly and no demo/sample candidates are displayed as real supply.
7. Test a real browser preview after deployment, but do not claim production success from branch CI.

## Recommended sequence

1. **Release-slice inventory:** identify the exact minimal commit/file set for one UI-only tool (Publisher Coach or Advertiser Planner); do not cherry-pick broad history.
2. **Matching hard-constraint slice:** isolate the server-side SQL and JS filters with their tests; review query parameterization and response privacy.
3. **Campaign brief UI slice:** add the brief UI/helper only alongside the matching API behavior it requires.
4. **Availability lifecycle:** hold until a dedicated staging D1 environment, migration rehearsal, publisher reconfirmation UX and rollback/operational plan are ready.
5. **Research evaluation:** keep offline until a lawful, consented, human-reviewed candidate pool exists; never substitute synthetic fixtures for market evidence.

Each slice must start from a clean current `main` base, contain only its required files and dependencies, pass its own CI, and be reviewed for GitHub automation side effects before a PR is opened. Do not merge this large feature branch wholesale.

## Evidence and limits

- Branch comparison returned 115 commits ahead, 0 behind, and 48 changed files.
- The most recent review-packet validation workflow run #90 completed successfully with 88 tests passing and zero failures: https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/52615676324
- The successful CI run is branch evidence only. It is not a production deployment or live-user test.
- The Cloudflare Pages canonical root remains subject to the separately tracked active phishing interstitial; this audit does not resolve or bypass it.
- No production D1 writes, migration, Worker deployment, Pages deployment, outbound contact, or user-facing data changes were made.

## Explicit non-goals

No payment, pricing, commission, wallet, escrow, paid placement, fabricated inventory, automated outreach, contact harvesting, or automatic publisher confirmation is introduced by this release plan.
