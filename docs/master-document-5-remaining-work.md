# PinkQueenPlus Ads — Master Document 5: Remaining Work Only
Date: 2026-12-27
Status: Active execution checklist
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
| M5-PR-001 | [PR #314 — Fix pretty listing links on GitHub Pages](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/314) | Open; not merged; GitHub reports mergeable. | Review the diff and checks; after owner approval, merge separately. Then verify real public listing URLs, fallback behavior, refresh/deep links, malformed IDs and 404 behavior on the deployed site. |
| M5-PR-002 | [PR #315 — Connect Workers AI semantic matching to Vectorize](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/315) | Open; not merged; GitHub reports mergeable. | Review namespace isolation, approved-listing-only indexing, read-before-write behavior, update handling and fallback. After owner-approved integration, prove end-to-end write/read/match using an actually approved test listing. Do not call Vectorize production-operational until this succeeds. |
| M5-PR-003 | [PR #316 — Follow discovered publisher advertising pages](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/316) | Open; not merged; GitHub reports mergeable. | Review same-host HTTPS, robots compliance, bounded fetches, retry rules and evidence provenance. After owner-approved merge, run a bounded test and confirm no cross-host or disallowed-page traversal. |
| M5-PR-004 | [PR #317 — Resume publisher discovery without retrying permanent policy blocks](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/317) | Open; not merged; GitHub reports mergeable. The 200-domain run and its evidence batch are on this PR branch, not yet integrated into main. | Review the complete 200-domain evidence batch, privacy redaction, checkpoint/resume behavior and tests. After owner approval, merge and verify the batch document and workflow are present on main. Do not repeat the completed 200-seed run. |

No PR in this section is authorized for automatic merge or deployment.

## B. Publisher discovery and real marketplace supply

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M5-GROW-001 | Human-review the 8 unique evidence-qualified domains from the completed 200-seed run. All 9 page records remain `requires_human_review`; inventory and price/availability remain `not_confirmed`. | Record a reviewer decision and source/date for each domain. Do not promote any record to confirmed inventory without direct, current evidence from the publisher. |
| M5-GROW-002 | Build the next bounded discovery batch after PR #317 is reviewed/integrated. The long-term target remains 10,000,000 evidence-backed opportunities; progress must be incremental, resumable and deduplicated. | A new run ID, seed list, checkpoint files, final queue counts, deduplicated domain count, evidence-qualified records, privacy scan and human-review document. Never count raw URLs or candidates as qualified prospects. |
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
| M5-LEGAL-001 | Perform a fresh repository-wide and live-site scan for currency symbols, monetary amounts, placement-price fields and payment prompts. | Zero public UI occurrences, including legacy or hidden forms, mobile layouts, metadata and listing detail pages. Remove any remaining monetary wording/fields only through reviewed changes. |
| M5-ANALYTICS-001 | Implement trustworthy, privacy-aware conversion measurement when real campaigns exist. | Distinguish raw redirects from unique visitors, inquiries and verified outcomes; do not claim sales or conversions from redirect counts. |

## F. Owner decisions / external dependencies

- Approve or reject each PR before merge. All four PRs above remain open at the date of this document.
- Provide an owner-controlled mailbox and consent for a real email-delivery test.
- Provide or approve isolated staging accounts for authentication and ownership tests.
- Decide whether the existing Cloudflare Pages `pages.dev` hostname may become canonical.
- Review discovery evidence and explicitly authorize any publisher contact or outreach.
- Approve any production write, Worker change, merge or deployment separately.

## Completion rules

A task is complete only when its acceptance evidence is recorded with a reproducible test, exact run/commit/deployment identifier where applicable, and the actual result. A code change, PR creation, green CI, database row count, or API acceptance response alone does not prove live production completion.

At each update:
1. Remove a task from this active list only after its acceptance evidence passes.
2. Keep blocked tasks with the exact missing dependency.
3. Do not duplicate completed work in future active checklists.
4. Never mark a prospect as inventory or an unmerged PR as deployed.
