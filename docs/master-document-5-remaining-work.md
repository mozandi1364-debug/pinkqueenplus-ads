# PinkQueenPlus Ads — Master Document 5: Remaining Work Only
Date: 2026-12-27 (refreshed after main-branch integration checks)
Status: Active execution checklist — stale PR entries reconciled against GitHub
Repository: https://github.com/mozandi1364-debug/pinkqueenplus-ads

> This document contains only unfinished work, pending owner decisions, and blocked acceptance tests. Completed implementation and discovery work has been removed from the active checklist and is not to be counted again. Update this document only when new evidence exists.

## Non-negotiable project rules

- Keep PinkQueenPlus Ads a free global advertising discovery marketplace.
- No paid services, credits, upgrades, purchased domain, or other spending.
- No prices, currencies, paid-placement wording, fees, commissions, wallet, escrow, withdrawals, or online-payment flows in the public product.
- Advertisers and publishers arrange any collaboration directly and freely; the platform does not process payments.
- Never create fake publishers, listings, users, reviews, metrics, inventory, availability, or campaign results.
- Keep candidate, discovered public page, evidence-qualified prospect, human-reviewed prospect, and confirmed advertising inventory as separate states. A prospect is not confirmed inventory.
- No publisher contact, form submission, account creation on third-party sites, or outreach email without explicit owner approval.
- No production D1 writes, production Worker changes, merge, or deployment without the owner's explicit approval.
- Do not edit branch `3d-hero-reference` or PR #3.
- Preserve the existing public site and user data. No destructive changes without explicit approval.
- Prefer read-only checks, bounded jobs, checkpoints, deduplication, privacy redaction, and free-tier-safe resource usage.

## A. Open pull requests — review and integration pending

| ID | Pull request | Current verified state | Remaining acceptance work |
|---|---|---|---|
| M5-PR-002 | [PR #315 — Connect Workers AI semantic matching to Vectorize](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/315) | Open draft; head `c1fb7693146819d0d127a19daa5152da23118589`; GitHub reports mergeable. Its 19 check runs show 18 success and 1 skipped; no submitted PR review is recorded. | Review namespace isolation, approved-listing-only indexing, D1 lifecycle migration, read-before-write behavior, update/delete handling and deterministic fallback. An additional fix is now committed to PR #315 head `de031897c0c17ea903e87c38ac0e2025e258a26b`: D1 lifecycle tracking rows are written only when a listing vector is missing or changed; a regression test asserts unchanged vectors cause zero D1 batch writes. A D1 schema preflight prevents Vectorize writes when the tracking migration is unavailable. The tracking lookup also repairs missing D1 rows without rewriting unchanged vectors. The latest CI run for this head is still running. After explicit owner approval, integrate separately; apply the D1 migration and deploy the Worker only with approval. Then prove live write/read/match with an actually approved test listing. Do not describe Vectorize as production-operational before that proof. |
| M5-PR-005 | [PR #336 — Keep listing metadata strictly free-only](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/336) | Open; source/test-only change; GitHub reports mergeable. All 19 check runs completed: 18 success and 1 skipped. | Review the regression test and ensure the new submission path stores `free`, not `negotiable`; after owner-approved merge/deployment, verify the live Worker path and existing records without writing production data. |
| M5-PR-006 | [PR #337 — Remove monetary terminology from public marketplace pages](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/337) | Open; modifies only `/pricing/` and `/trust/` page copy; CI/preview validation pending. | Confirm neutral copy remains accurate and accessible, then after owner-approved integration recheck all public routes, metadata and mobile layouts for monetary terminology.

**Integrated and removed from the active queue:** PR #314 (pretty listing URL fallback) merged; PR #317 (resumable 200-domain discovery) merged; PR #331 (bounded same-host official advertising/media-kit follow-up) merged. PR #316 was closed without merge because its scope was superseded by PR #331. The 200-domain run must not be repeated.

No new merge, production D1 write, Worker change or deployment is authorized by this checklist.

## B. Publisher discovery and real marketplace supply

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M5-GROW-001 | Human-review the 8 unique evidence-qualified domains from the completed 200-seed run. All 9 page records remain `requires_human_review`; inventory and price/availability remain `not_confirmed`. A read-only page recheck on 2026-12-27 found: Axios page renders only a shell; Daily News Egypt page is dated 2012; Gizmodo's official ad page is accessible (published 2024-07-04); Jerusalem Post's official ad page is accessible but its audience figures are publisher claims; News24's page has an Advertising heading but little direct sales detail; NME's ad page is dated 2016; The Scotsman's page routes business marketing through Localeyes; Times of Oman describes banner formats and links rate cards but gives no verified current availability. These snapshots do not authorize promotion or outreach. | Record a reviewer decision and source/date for each domain. Do not promote any record to confirmed inventory without direct, current evidence from the publisher. |
| M5-GROW-002 | Prepare the next bounded discovery batch using the now-integrated checkpointed pipeline. Do not reuse the completed 200-seed manifest; source a fresh, deduplicated seed list and run only after checking current free-tier and workflow limits. The long-term target remains 10,000,000 evidence-backed opportunities. | A new run ID, seed list, checkpoint files, final queue counts, deduplicated domain count, evidence-qualified records, privacy scan and human-review document. Never count raw URLs or candidates as qualified prospects. |
| M5-GROW-003 | Reach the first 20 real publishers and obtain the first genuine collaboration. Current production listing count is zero; research prospects are not publishers who consented to list. | Explicit publisher consent, verified identity/source, accurate listing details, moderation approval and a live public listing. No unsolicited outreach. |
| M5-GROW-004 | Verify actual advertising inventory, formats, audience evidence and availability with publishers. | Current publisher-supplied evidence and human review. Keep price and payment details out of the platform UI and data surfaced publicly. |
| M5-GROW-005 | Acquire the first real advertisers and validate advertiser demand without fabricating campaigns or results. | Real user consent, a genuine inquiry/collaboration record and end-to-end audit evidence. |

## C. AI, Vectorize and agent execution

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M5-AI-001 | Complete the Vectorize integration only after PR #315 is approved and integrated. | Demonstrated approved-listing embedding/index write, retrieval by advertiser query, namespace isolation, update/delete lifecycle and deterministic fallback; record live index counts and request results. |
| M5-AI-002 | Connect the discovery pipeline, D1 and AI matching into one evidence-safe workflow. | A traceable test from a discovered page through evidence review to an approved listing and matching result. No candidate may enter the public matching index before approval. |
| M5-AI-003 | Establish genuinely executing independent AI agents rather than treating database rows or agent roster entries as running models. | Each agent has a defined task, executable trigger, bounded permissions, recorded run, output artifact, error state and measurable completion evidence. Do not claim thousands of independent agents based only on row counts. |
| M5-AI-004 | Continue global geographic coverage across countries, regions and cities using bounded, deduplicated jobs. | Run logs and verified source records by geography; respect robots rules, provider limits and privacy restrictions. |

## D. Authentication, access and user journey

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M5-AUTH-001 | Confirm real email verification and password-reset delivery to an owner-controlled mailbox. | A consented test with delivery evidence and successful token verification/reset. An API acceptance response alone is not proof of inbox delivery. |
| M5-AUTH-002 | Complete two-account ownership-isolation E2E tests. | Two isolated test accounts prove that each can access only its own private records; include cross-account denial tests. |
| M5-AUTH-003 | Complete the real signup → publisher listing submission → moderation → public detail → private messaging flow. | A complete test using approved test accounts and genuine test listing data, with privacy and authorization assertions. |
| M5-ACCESS-001 | Configure Cloudflare Access for operator-only tools while keeping public admin routes unavailable. | Owner-approved operator identity and policy; test allowed and denied sessions. |
| M5-SEC-001 | Implement and test MFA if the owner still requires it. | Enrollment, challenge, recovery and rate-limit tests; public capability status must remain “unavailable” until verified. |

## E. Hosting, SEO, privacy and product integrity

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M5-ARCH-001 | Decide whether Cloudflare Pages `pages.dev` becomes the canonical host. No custom domain is owned and no domain purchase is permitted. | Explicit owner decision, then verify canonical tags, redirects, sitemap, robots, search indexing and consistent live content. |
| M5-SEC-002 | Recheck same-origin authentication and session-cookie security as hosting routes evolve. | Verify HttpOnly/Secure/SameSite cookie behavior, CSRF protections, CSP, HSTS, frame/referrer/permissions policies and no sensitive token exposure in browser storage. |
| M5-SEO-001 | Verify every public listing detail route and dynamic sitemap against real approved listings after inventory exists. | Live tests for valid, missing, malformed, private and unavailable records; correct canonical/OG/Twitter/structured data and no private-field leakage. |
| M5-LEGAL-001 | Perform a fresh repository-wide and live-site scan for currency symbols, monetary amounts, placement-price fields and payment prompts. | Repository source scan (2026-12-27) found public listing APIs mask `price_text` and hardcode `free`, but the submission handler still stored the legacy value `negotiable` and an internal agent instruction still mentioned placement price. PR #336 proposes the source/test correction. A read-only live check of the homepage, `/pricing/`, `/listings/`, `/publishers/`, `/advertisers/`, `/trust/` and `/status/` found no numeric placement prices, currency amounts, price-entry fields or payment prompts. The `/pricing/` and `/trust/` pages did contain monetary terminology; PR #337 now proposes neutral replacement copy. This item remains open until PRs #336 and #337 are reviewed/integrated with owner approval and the complete live public route/metadata/mobile scan passes. |
| M5-ANALYTICS-001 | Implement trustworthy, privacy-aware conversion measurement when real campaigns exist. | Distinguish raw redirects from unique visitors, inquiries and verified outcomes; do not claim sales or conversions from redirect counts. |

## F. Owner decisions / external dependencies

- Review and explicitly approve PRs #315, #336 and #337 before merge. PRs #314 and #317 and #331 are already merged; PR #316 was superseded and closed.
- Provide an owner-controlled mailbox and consent for a real email-delivery test.
- Provide or approve isolated staging accounts for authentication and ownership tests.
- Decide whether the existing Cloudflare Pages `pages.dev` hostname may become canonical.
- Decide whether the free-only policy explanation on `/pricing/` and `/trust/` should remain; the live check found no monetary amounts or payment inputs but did find explanatory monetary terminology.
- Review discovery evidence and explicitly authorize any publisher contact or outreach.
- Approve any production write, Worker change, merge or deployment separately.

## Completion rules

A task is complete only when its acceptance evidence is recorded with a reproducible test, exact run/commit/deployment identifier where applicable, and the actual result. A code change, PR creation, green CI, database row count, or API acceptance response alone does not prove live production completion.

At each update:
1. Remove a task from this active list only after its acceptance evidence passes.
2. Keep blocked tasks with the exact missing dependency.
3. Do not duplicate completed work in future active checklists.
4. Never mark a prospect as inventory or an unmerged PR as deployed.
