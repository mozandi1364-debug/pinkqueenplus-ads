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

## A. Pull request integration

No implementation pull requests remain open from this rollout. The following changes are integrated into `main`:

- PR #336 merged: free-only publisher submission metadata (`pricing_model = free`) and removed the internal paid-placement instruction. Merge commit: `0c67131ce22e9906501a4698fded5da7570c0f9a`.
- PR #337 merged: monetary-neutral public copy on `/pricing/`, `/trust/` and `/publisher-opportunities/`; removed the monetary capability registry item. Merge commit: `62bf51e5259f753126cfbf11eb98ea12032dd865`.
- PR #338 merged: quota-safe Vectorize semantic matching, `approved-listings` namespace, transient advertiser query embeddings, D1 tracking recovery and bounded stale-vector cleanup. Merge commit: `fb335cd767199fd39ab22e098a2b564a6b663080`.
- PR #339 merged: D1 schema now permits the free-only listing value while preserving existing listing metadata and indexes. Merge commit: `1fa1045663528169131d6637d76cddd01a9694a9`.
- PR #315 was closed as superseded by PR #338. PRs #314, #317 and #331 were already merged; PR #316 was superseded and closed.

Production rollout completed under the owner's explicit approval:
- Applied `20261227_free_listing_pricing_model.sql` and `20261227_semantic_vector_index.sql` to production D1 database `pinkqueenplus-ads-db`.
- Verified `pp_listings.pricing_model` accepts `free`, the semantic index table exists, all six listing indexes remain, and `PRAGMA foreign_key_check` returns no rows.
- Deployed Worker version `103` (`11efd6b6-c90b-4449-95d3-a41315580414`) at 100% traffic. Deployment ID: `2f2aedf8-55ec-403b-897c-201557f75ca6`.
- Live Worker health returned `operational` with database `connected`; public listings API returned an empty list and the expected approved-only notice.
- Production currently has zero approved active listings. Therefore a real Vectorize embedding write/read/match acceptance test remains blocked until a genuine publisher listing is approved. Do not claim matching is exercised on live inventory yet.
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
| M5-AI-001 | Complete the live Vectorize acceptance test using at least one genuine, approved publisher listing. The code, D1 tracking table and Worker version 103 are deployed; production currently has zero approved active listings. The 18 vectors already in the index are `prospect-*` discovery leads, not approved listing inventory. | Demonstrated approved-listing embedding/index write, retrieval by advertiser query, namespace isolation, update/delete lifecycle and deterministic fallback using a genuine approved listing; record namespace-specific index counts and request results. |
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
| M5-LEGAL-001 | Perform a fresh repository-wide and live-site scan for currency symbols, monetary amounts, placement-price fields and payment prompts. | PR #336 and PR #337 are merged and their copy is live. PR #340 removes the additional monetary wording found in the About, Campaign Toolkit, Europe/Germany market guides, Matching, Messages, Privacy, small-business resource guide and Terms pages. Its eight CI checks passed before merge. After PR #340, all 26 public HTML routes were rechecked across live fetch batches; no monetary wording, amounts, currency symbols, price-entry fields or payment prompts remained. A substring match on `feedback` was a false positive, not a monetary reference. PR #341 then updated Matching, Privacy, Trust and the public capability registry to reflect deployed Vectorize state. Its Pages deployment succeeded, and live Matching, Privacy, Trust and `status/capabilities.json` fetches confirm the deployed wording is visible. |
| M5-ANALYTICS-001 | Implement trustworthy, privacy-aware conversion measurement when real campaigns exist. | Distinguish raw redirects from unique visitors, inquiries and verified outcomes; do not claim sales or conversions from redirect counts. |

## F. Owner decisions / external dependencies

- Owner approved merge and rollout on 2026-12-27. PRs #336, #337, #338, #339, #340 and #341 are merged; PR #315 was closed as superseded by PR #338. PRs #314, #317 and #331 were already merged; PR #316 was superseded and closed. Production D1 migrations are applied and Worker version 103 is deployed.
- Provide an owner-controlled mailbox and consent for a real email-delivery test.
- Provide or approve isolated staging accounts for authentication and ownership tests.
- Decide whether the existing Cloudflare Pages `pages.dev` hostname may become canonical.
- Provide one genuine publisher listing through the normal account and moderation flow so Vectorize write/read/match can be tested without fabricating data.
- Review discovery evidence and explicitly authorize any publisher contact or outreach.
- The 2026-12-27 approval covered merging PRs #336, #337, #338 and #339, applying the two D1 migrations, and deploying Worker version 103. Any unrelated destructive data change or external publisher contact still requires separate permission.

## Completion rules

A task is complete only when its acceptance evidence is recorded with a reproducible test, exact run/commit/deployment identifier where applicable, and the actual result. A code change, PR creation, green CI, database row count, or API acceptance response alone does not prove live production completion.

At each update:
1. Remove a task from this active list only after its acceptance evidence passes.
2. Keep blocked tasks with the exact missing dependency.
3. Do not duplicate completed work in future active checklists.
4. Never mark a prospect as inventory or an unmerged PR as deployed.
