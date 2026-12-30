# PINKQUEENPLUS ADS — MASTER DOCUMENT 6

> **SUPERSEDED — ARCHIVE ONLY (2026-12-30).** این سند دیگر چک‌لیست اجرایی فعال نیست. مرجع یکتای کارهای باقی‌مانده، وضعیت‌ها و معیارهای پذیرش در [MASTER_INTELLIGENT_MARKETPLACE_STRATEGY_2026-12-29.md](./MASTER_INTELLIGENT_MARKETPLACE_STRATEGY_2026-12-29.md) است. موارد باز این سند با نسخهٔ 2.0 تطبیق داده شده‌اند؛ برای جلوگیری از دوباره‌کاری، از این فهرست قدیمی وظیفهٔ جدید ایجاد نکنید. این نسخه فقط برای سابقه نگهداری می‌شود.

## Remaining Work Only

Date: 2026-12-27
Status: Active execution checklist
Repository: https://github.com/mozandi1364-debug/pinkqueenplus-ads
Previous document: Master Document 5 (superseded)

> This document lists only work that is still unfinished, blocked, or awaiting an owner decision. Completed implementation, merged pull requests, finished deployments, and passed audits are intentionally excluded. Do not re-add completed work unless new evidence shows a regression.

## 1. Non-negotiable project rules

- PinkQueenPlus Ads remains a free global advertising discovery marketplace.
- Official canonical public host: `https://pinkqueenplus-ads-preview.pages.dev/`. Keep the existing free Cloudflare Pages hostname; do not buy a domain, upgrade a plan, purchase credits, or use paid services.
- The public product must not display prices, currencies, paid-placement wording, fees, commissions, wallets, escrow, withdrawals, or online-payment flows.
- Advertisers and publishers arrange any collaboration directly and freely; the platform does not process payments.
- Never fabricate publishers, listings, users, reviews, metrics, inventory, availability, campaign results, or testimonials.
- Keep these states separate: candidate, discovered public page, evidence-qualified prospect, human-reviewed prospect, and confirmed advertising inventory.
- A discovery prospect is not a publisher who consented to list, and is not confirmed advertising inventory.
- No publisher contact, form submission, third-party account creation, or outreach email without explicit owner approval.
- No production database writes, Worker changes, merge, or deployment without the owner's explicit approval.
- Do not edit branch `3d-hero-reference` or PR #3.
- Preserve the existing public site and user data. No destructive changes without explicit approval.
- Prefer read-only checks, bounded jobs, checkpoints, deduplication, privacy redaction, and free-tier-safe resource usage.

## 2. Publisher discovery and real marketplace supply

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M6-GROW-001 | Human-review the 8 unique evidence-qualified domains from the completed 200-seed discovery run. The 9 page records remain `requires_human_review`; inventory and availability remain unconfirmed. Current evidence notes: Axios page renders only a shell; Daily News Egypt page is dated 2012; Gizmodo's official ad page is accessible (published 2024-07-04); Jerusalem Post's ad page is accessible but audience figures are publisher claims; News24 has an Advertising heading but limited direct sales detail; NME's ad page is dated 2016; The Scotsman's page routes business marketing through Localeyes; Times of Oman describes banner formats and links rate cards but current availability is unverified. | Record a human reviewer decision, source URL and review date for each domain. Promote no prospect to confirmed inventory without direct, current publisher evidence. |
| M6-GROW-002 | Prepare the next bounded discovery batch using the integrated checkpointed pipeline. Do not reuse the completed 200-seed manifest. Build a fresh deduplicated seed list and check current free-tier/workflow limits before starting. Long-term target: 10,000,000 evidence-backed opportunities. | New run ID, seed manifest, checkpoints, queue totals, deduplicated domain count, evidence-qualified records, privacy scan and human-review document. Raw URLs and candidates must not be counted as qualified prospects. |
| M6-GROW-003 | Obtain the first 20 real publishers and the first genuine collaboration. Current production approved-listing count is zero. Research prospects are not consenting publishers. | Explicit publisher consent, verified identity/source, accurate listing details, moderation approval and a live public listing. No unsolicited outreach. |
| M6-GROW-004 | Verify real advertising inventory, formats, audience evidence and availability with publishers. | Current publisher-supplied evidence and human review. Keep price and payment details out of the platform UI and public data. |
| M6-GROW-005 | Acquire the first real advertisers and validate advertiser demand without fabricating campaigns or results. | Real user consent, a genuine inquiry/collaboration record and end-to-end audit evidence. |

## 3. AI, Vectorize and agent execution

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M6-AI-001 | Complete the live Vectorize acceptance test using at least one genuine, approved publisher listing. The semantic-matching code, D1 tracking table and Worker version 103 are deployed, but Production currently has zero approved active listings. The 18 vectors already in the index are `prospect-*` discovery leads, not approved listing inventory. | Demonstrate approved-listing embedding/index write, retrieval by advertiser query, namespace isolation, update/delete lifecycle and deterministic fallback using a genuine approved listing. Record namespace-specific index counts and request results. |
| M6-AI-002 | Connect discovery, evidence review, D1 and AI matching into one traceable, evidence-safe workflow. | Demonstrate a real discovered page progressing through human review to an approved listing and matching result. No candidate may enter the public matching index before approval. |
| M6-AI-003 | Establish genuinely executing independent AI agents; database rows and agent roster entries alone do not prove execution. | Each agent has a defined task, executable trigger, bounded permissions, recorded run, output artifact, error state and measurable completion evidence. Do not claim thousands of independent agents from row counts. |
| M6-AI-004 | Continue global geographic coverage across countries, regions and cities using bounded, deduplicated jobs. | Run logs and verified source records by geography; respect robots rules, provider limits and privacy restrictions. |

## 4. Authentication, access and user journey

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M6-AUTH-001 | Confirm real email verification and password-reset delivery to an owner-controlled mailbox. | A consented test with inbox delivery evidence and successful token verification/reset. API acceptance alone is not proof of inbox delivery. |
| M6-AUTH-002 | Complete two-account ownership-isolation end-to-end tests. | Two isolated test accounts prove each can access only its own private records; include cross-account denial tests. |
| M6-AUTH-003 | Complete the real signup → publisher listing submission → moderation → public detail → private messaging flow. | Complete test using approved test accounts and genuine test listing data, with privacy and authorization assertions. |
| M6-ACCESS-001 | Configure Cloudflare Access for operator-only tools while keeping public admin routes unavailable. | Owner-approved operator identity and policy; test both allowed and denied sessions. |
| M6-SEC-001 | Implement and test MFA if the owner still requires it. | Enrollment, challenge, recovery and rate-limit tests. Public capability status must remain unavailable until verified. |

## 5. Hosting, SEO, privacy and product integrity

Canonical-host decision: the owner has selected `https://pinkqueenplus-ads-preview.pages.dev/` as the official canonical host. Live verification on 2026-12-27 confirmed a successful Cloudflare Pages Production deployment from `main`, the root page and key public routes, canonical metadata pointing to the Pages hostname, `robots.txt` pointing to the Pages sitemap, and a 21-URL sitemap using only the Pages hostname. GitHub Pages remains accessible as a legacy mirror; a cross-host redirect and Google Search Console canonical/indexing confirmation have not been verified and must not be claimed.

| ID | Remaining work | Acceptance evidence |
|---|---|---|
| M6-SEC-002 | Recheck same-origin authentication and session-cookie security as hosting routes evolve. | Verify HttpOnly/Secure/SameSite cookie behavior, CSRF protections, CSP, HSTS, frame/referrer/permissions policies and no sensitive token exposure in browser storage. |
| M6-SEO-001 | Verify every public listing detail route and dynamic sitemap after real approved listings exist. | Live tests for valid, missing, malformed, private and unavailable records; correct canonical/OG/Twitter/structured data and no private-field leakage. |
| M6-ANALYTICS-001 | Implement trustworthy, privacy-aware conversion measurement when real campaigns exist. | Distinguish raw redirects from unique visitors, inquiries and verified outcomes. Do not claim sales or conversions from redirect counts. |

## 6. Owner decisions and external dependencies

- Provide an owner-controlled mailbox and consent for a real email-delivery test.
- Provide or approve isolated staging accounts for authentication and ownership tests.
- Provide one genuine publisher listing through the normal account and moderation flow so Vectorize write/read/match can be tested without fabricating data.
- Review the discovery evidence and explicitly authorize any publisher contact or outreach.
- Any unrelated production change, destructive data change, or external publisher contact requires separate explicit approval.

## 7. Completion and reporting rules

A task is complete only when its acceptance evidence is recorded with a reproducible test, exact run/commit/deployment identifier where applicable, and the actual result. A code change, PR creation, green CI, database row count, or API acceptance response alone does not prove live production completion.

At every update:
1. Remove a task from this active list only after its acceptance evidence passes.
2. Keep blocked tasks with the exact missing dependency.
3. Do not duplicate completed work in future active checklists.
4. Never mark a prospect as inventory or an unmerged PR as deployed.
5. Keep this document focused on remaining work only.
