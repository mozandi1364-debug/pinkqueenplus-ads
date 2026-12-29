# PinkQueenPlus Ads — Master Strategy & Intelligent Marketplace Roadmap
**Document:** Product and engineering north star  
**Version:** 1.0  
**Date:** 2026-12-29  
**Status:** Strategic plan; not a claim that every item is implemented or deployed.

> **Core principle: PinkQueenPlus Ads is the intelligent marketplace for discovering and matching advertising opportunities.**  
> **فارسی:** بازار هوشمند کشف و تطبیق فرصت‌های تبلیغاتی

This is the strategic reference for future product, AI, engineering, trust, and audience-growth work. It does not replace existing technical master documents, issues, security reports, or the public roadmap. Before opening work, check the repository, issues, pull requests, deployments, and this document's completion evidence. Do not repeat completed work.

## 1. Product mission and user promise

PinkQueenPlus Ads helps two sides discover each other and make better-informed direct decisions:

- **Advertisers** explain what they want to promote, whom they want to reach, where, in which language, and through which formats.
- **Publishers** describe their real channels, audience, geography, formats, editorial context, evidence, and collaboration preferences.
- **The marketplace** discovers relevant opportunities, explains why they may fit, identifies missing evidence, and helps both sides take the next consent-based step.

The product is not merely a directory, lead scraper, ad network, auction, payment intermediary, or promise of campaign results. Its distinguishing value is trustworthy discovery + explainable matching + practical AI assistance.

**Product promise:** “Describe your goal. Discover relevant, evidence-aware advertising opportunities. Understand why they match. Contact the other party directly when both sides choose.”

No promise of guaranteed reach, ranking, sales, leads, conversions, or campaign performance.

## 2. Non-negotiable principles

1. **Free access:** no public prices, currencies, paid placement, fees, commissions, payment processing, wallets, escrow, or withdrawal features. Commercial terms are discussed directly between the parties outside the platform.
2. **Truth before growth:** never invent users, publishers, advertisers, listings, audience metrics, inventory, opt-ins, partnerships, traffic, or results.
3. **Evidence labels:** distinguish discovered prospect, advertising-page evidence, publisher-confirmed, listing submitted, moderation approved, metrics verified, and collaboration confirmed. These states are not interchangeable.
4. **Human control:** AI may discover, summarize, classify, explain, recommend, and draft. It must not independently publish a listing, contact a person, make a commitment, sign an agreement, or change commercial terms.
5. **Privacy by design:** collect the minimum data needed. Do not infer sensitive personal traits or use them for targeting. Do not expose private contact details or internal research ledgers.
6. **Explainability:** every match should show factors used, evidence quality, evidence age, and important missing information.
7. **No fabricated certainty:** uncertainty, stale evidence, model failure, empty inventory, and unverified claims must be visible.
8. **Free-tier sustainability:** prefer existing infrastructure, bounded workloads, caching, batching, local tests, and graceful rules-based fallbacks. Never activate paid services or consume metered tools without explicit approval.
9. **Security and reversibility:** least privilege, server-side authorization, tenant isolation, rate limits, audit trails, backups, safe migrations, and rollback plans.
10. **Accessibility and global usability:** mobile-first, keyboard-accessible, clear language, localization-ready data, and performance-conscious pages.
11. **No evasion:** do not use alternate hosts, preview URLs, redirects, or technical workarounds to evade a provider's active safety or abuse interstitial.
12. **No duplicate work:** verify the existing implementation and evidence before creating another issue, workflow, script, migration, report, or feature.

## 3. Current baseline — evidence-aware snapshot

This is a snapshot of known work on 2026-12-29, not a substitute for rechecking the live repository before implementation.

### Existing work — do not rebuild without a demonstrated defect
- Cloudflare Pages is connected to the GitHub repository; production is configured from the main branch, while branch previews are separate from production.
- Worker + D1 application architecture and existing authentication/authorization protections are present.
- The product already has structured matching and a semantic-matching path with bounded Workers AI usage and a rules-only fallback.
- The **AI Campaign Brief Matcher** has been implemented on branch feature/ai-campaign-brief-matching-20261229: natural-language brief input, bounded phrase extraction, semantic preview, explainable factors, and no outbound actions.
- For that feature branch, local module syntax/unit checks and inline page-JavaScript compilation passed; Cloudflare Pages Preview build/deploy completed and the preview artifact included the matching page and helper module.
- That feature branch is not merged to main; GitHub Actions CI has not yet been confirmed for its final head; it is not a production feature and has not been validated with real users.
- Existing publisher discovery scripts and research documents are evidence-first and bounded. Research prospects are not confirmed publishers, inventory, or partners.
- Existing accessibility smoke tests include bounded keyboard focus-indicator checks. They do not prove full WCAG conformance or replace manual screen-reader testing.
- Existing SEO, security, production-health, and workflow-audit work must be checked against their latest runs and current main commit before being repeated.

### Current material blockers and caveats
- The canonical Pages hostname pinkqueenplus-ads-preview.pages.dev has an active Cloudflare phishing interstitial under an open false-positive review. The appeal allowance is exhausted. Do not send duplicate appeals, claim it is resolved, or bypass the interstitial. Public root access remains blocked until Cloudflare changes the mitigation.
- A successful Pages build/deployment is not proof that the canonical public homepage is accessible.
- A green API/health monitor is not proof of the complete public visitor journey.
- The current product may have no real approved publisher inventory. Matching must show an honest empty state rather than invented examples.
- Existing research branches, draft PRs, and preview deployments are not production releases.
- Some workflow and research changes are intentionally unmerged to avoid unnecessary automation, metered usage, or production risk.

### Baseline numbers must be refreshed, not assumed
At the last recorded research checkpoint: 19 previously reviewed publisher pages showed some advertising/partnership language, but there were zero owner-confirmed opt-ins, zero verified inventory, zero confirmed advertisers, and zero confirmed collaborations. Later regional prospect documents add research candidates but do not change those conversion counts. Recalculate from current evidence before publishing any number.

## 4. Product architecture — the intelligent opportunity loop

1. **Understand intent:** translate an advertiser brief into structured, bounded, non-sensitive campaign requirements.
2. **Understand supply:** normalize publisher profiles, channels, formats, geography, language, audience descriptions, evidence, and availability.
3. **Discover:** retrieve candidate opportunities from approved marketplace listings and carefully reviewed public evidence.
4. **Match:** combine semantic relevance with hard constraints and transparent structured factors.
5. **Explain:** show why a result fits, what is uncertain, and what information is missing.
6. **Improve readiness:** coach the advertiser to clarify a brief and the publisher to complete an evidence-backed profile.
7. **Enable consent:** let each party decide whether to contact the other directly.
8. **Learn safely:** use privacy-preserving, aggregated quality feedback to improve ranking and product usability without silently changing claims or targeting people.

A public web page must never become an approved listing automatically.

## 5. AI capability portfolio — build in this order

Do not launch a large number of superficial “agents.” Build a small number of useful, testable capabilities first. Each must have a user problem, input/output contract, evidence rules, safety boundary, cost budget, test plan, and measurable acceptance criteria.

### A. AI Campaign Brief Matcher — current prototype
**Purpose:** help advertisers describe intent naturally and discover relevant approved publisher listings.

Next actions:
- Run final branch CI and relevant tests; fix failures before release.
- Test semantic retrieval against controlled, clearly labeled fixtures and verify no cross-account or unapproved-listing leakage.
- Evaluate relevance with a human-reviewed test set: precision at 5, useful-match rate, false-positive rate, and empty-state correctness.
- Confirm rules-only fallback works when AI is unavailable or the daily allowance is exhausted.
- Show matching factors and distinguish declared from independently verified metrics.
- Do not merge or deploy until canonical-site access and release criteria are reviewed.

### B. AI Publisher Coach
**Purpose:** guide a publisher through a complete, credible profile without inventing claims.

**First milestone:** the private, local-only Publisher Profile Coach is implemented at /publisher-coach/. It checks required fields, flags vague/invalid inputs, and prepares a draft from publisher-supplied facts only. It is deliberately deterministic rather than generative: it does not call a model, upload input, persist data, submit listings, or contact anyone. See docs/PUBLISHER_PROFILE_COACH.md. A separately budgeted, privacy-reviewed model-assisted stage remains planned.

Workflow:
- Check profile completeness: organization/property identity, URL ownership evidence, geography, language, channel, formats, audience description, content categories, contact/consent preference, and evidence dates.
- Identify missing or contradictory fields.
- Suggest clearer descriptions and listing structure using only publisher-provided facts.
- Mark every suggestion as a draft until the publisher confirms it.
- Explain how to submit dated first-party analytics for optional metrics verification.
- Never generate audience sizes, engagement rates, inventory availability, testimonials, or performance claims.

Acceptance: every factual suggestion maps to a supplied field or evidence reference; unknown values remain unknown; publisher can edit/reject/delete a draft; no automatic publication or outreach.

### C. AI Advertiser Planner
**Purpose:** convert a rough goal into a clear, realistic campaign brief.

Outputs: clarifying questions only when material; suggested geography, language, audience context, channel formats, timing, and measurement ideas clearly marked as suggestions; transparent brief-completeness checklist; assumptions requiring human confirmation.

Guardrails: no sensitive inference, no promised results, no fabricated budget/pricing, no contact or booking.

### D. Explainable AI Matchmaker
**Purpose:** improve matching after enough real approved listings exist.

Potential factors: intent/topic relevance; country/region fit; language fit; format compatibility; declared audience overlap; content and brand-safety suitability; evidence freshness and verification level; availability only when explicitly confirmed.

Requirements:
- Show factor contributions and missing data.
- Hard constraints must not be overridden by semantic similarity.
- Separate relevance from trust/evidence quality.
- Avoid one opaque “AI score” as the only explanation.
- Provide “why not matched?” explanations where practical.
- Benchmark against a human-reviewed relevance set before changing ranking.

### E. AI Trust & Evidence Reviewer
**Purpose:** help moderators assess publisher-submitted evidence.

It may detect missing dates, mismatched domains, stale media kits, inconsistent metrics, duplicate properties, and unsupported claims; extract candidate facts with source references; and recommend a review queue with reasons.

It must not approve itself, treat a public ad page as current inventory, mark self-reported metrics independently verified, infer ownership/consent from a contact page, or expose private evidence to other users.

### F. AI Market Radar
**Purpose:** identify broad market and supply gaps.

Examples: countries/languages/categories with few approved listings; formats advertisers request but publishers rarely offer; stale evidence requiring revalidation; repeated mismatch reasons.

Use aggregated marketplace data and reviewed public sources. Never convert a scraped prospect into an active listing or claim demand without actual user evidence.

### G. AI Collaboration Assistant
**Purpose:** prepare a neutral, editable collaboration summary after both parties choose to engage.

It may prepare a checklist of deliverables, formats, dates, tracking, approvals, and responsibilities; summarize terms supplied by the parties; and identify ambiguous terms.

It must not negotiate autonomously, create legal certainty, accept terms, sign, send messages, or handle money. Both parties review and communicate directly.

### H. AI Help & Onboarding Guide
**Purpose:** answer product questions using current, versioned product documentation and guide users through the actual interface.

Requirements: cite relevant help pages; distinguish current features from planned features; avoid promising unavailable workflows; collect feedback only with clear consent.

## 6. Matching and evidence data model

Use explicit, auditable lifecycle states rather than a single “verified” flag.

Suggested publisher lifecycle:
discovered prospect → advertising-page evidence found → owner opted in → listing submitted → moderation approved → metrics verified (optional) → collaboration confirmed.

Not every record reaches every state. State transitions require evidence and a named human/system actor. A later state must not be inferred from an earlier one.

Minimum evidence metadata:
- source URL and source type;
- observation/review date;
- page or document title;
- exact claim supported;
- evidence excerpt or securely stored reference;
- reviewer and decision;
- verification method;
- expiry/recheck date;
- confidence/limitations;
- consent scope and timestamp where relevant.

Keep private research and contact/consent records out of public pages and static deployment artifacts. Apply access controls and retention rules. Never place secrets, private ledgers, or raw personal contact details in public repository documentation.

## 7. Engineering roadmap and release gates

### Phase 0 — protect the foundation
- Maintain a single canonical production deployment path and document it.
- Keep production and preview environments visibly distinct.
- Resolve the Cloudflare phishing interstitial through the existing review process; do not bypass it.
- Reconcile workflow audit findings and identify duplicate/legacy-host checks that could create false confidence.
- Review workflow schedules and write-capable jobs; do not run high-volume discovery/import workflows without a specific approved plan.
- Confirm D1 backup/restore and migration rollback procedures.
- Verify API authorization, tenant isolation, rate limits, input validation, security headers, secret handling, and audit logs.
- Keep production data read-only during audits unless a reviewed migration is explicitly approved.

**Exit gate:** canonical homepage is publicly reachable without an interstitial; health checks cover the real public journey; critical security and rollback checks have evidence.

### Phase 1 — finish the first useful AI experience
- Validate AI Campaign Brief Matcher with CI, security tests, and controlled relevance fixtures.
- Confirm exact model, limits, fallback behavior, and daily cost ceiling from current Worker configuration.
- Add user-facing explanations and honest no-inventory state.
- Perform mobile and desktop usability checks.
- Release only after code review, required approvals, production deployment, and post-deploy verification.

**Exit gate:** test evidence, deployment SHA, live journey, and no cross-tenant/unapproved data leakage.

### Phase 2 — publisher and advertiser readiness
- Build AI Publisher Coach with draft-only outputs.
- Build AI Advertiser Planner with structured, editable brief output.
- Add field-level provenance and validation.
- Make onboarding usable without an AI model; AI should enhance, not block, completion.

**Exit gate:** users can complete both profiles accurately without fabricated fields or forced AI usage.

### Phase 3 — trusted matching
- Build a human-reviewed evaluation dataset from approved test listings and consented real listings.
- Measure precision@5, recall where labels permit, false-positive rate, empty-state accuracy, and explanation usefulness.
- Separate semantic relevance, structured fit, and evidence trust.
- Add feedback controls such as relevant/not relevant and a reason; prevent feedback manipulation and avoid sensitive profiling.
- Tune ranking only when the evaluation set demonstrates an improvement.

**Exit gate:** measured improvement over the existing baseline without increasing unsupported claims or privacy risk.

### Phase 4 — trust operations and market intelligence
- Add moderator review queues and AI evidence summaries.
- Add expiry/revalidation reminders for evidence and availability.
- Add aggregate market-gap dashboards.
- Add duplicate detection across domains, brands, and publisher properties.
- Make every automated finding reviewable and reversible.

**Exit gate:** moderators can trace every decision to evidence and undo incorrect classifications.

### Phase 5 — collaboration workflow
- Let users request contact only through explicit user action and consent.
- Keep messages and agreement terms under the parties' control.
- Add an editable collaboration checklist and status tracker.
- Keep commercial terms off-platform and do not add payments or commissions.

**Exit gate:** both parties explicitly consent; no AI agent can send or accept terms autonomously.

### Phase 6 — sustainable global growth
- Improve localization, regional discovery, accessibility, mobile performance, search metadata, and community documentation.
- Expand country/category coverage only when evidence and review capacity exist.
- Create helpful public resources for advertisers and publishers.
- Invite real users through transparent, opt-in channels; do not buy traffic, fabricate engagement, spam, or scrape private contacts.

**Exit gate:** growth metrics are based on genuine, consented users and active, moderated listings.

## 8. Technical architecture principles

- **Frontend:** mobile-first, accessible, fast, semantic HTML, progressive enhancement, and clear loading/error/empty states.
- **API:** same-origin where possible; validate inputs server-side; enforce role and record ownership on every sensitive route.
- **Database:** explicit migrations, indexes for real query patterns, bounded pagination, tenant isolation, and documented retention.
- **AI inference:** server-side for protected operations; strict quotas, per-user/per-day budgets, request-size limits, timeouts, capped retries, and deterministic fallback.
- **Retrieval:** approved records only; metadata filters before semantic ranking; tenant and status filters enforced server-side.
- **Evidence store:** source provenance, timestamp, expiry, reviewer, and immutable decision history where appropriate.
- **Observability:** structured logs without secrets or unnecessary personal data; track latency, error rates, AI fallback rates, quota usage, and matching outcomes.
- **Testing:** unit, integration, authorization, two-account isolation, mobile/desktop browser, keyboard, accessibility, migration, and post-deploy smoke tests.
- **Deployment:** preview proves build behavior only; production completion requires merged commit, successful production deployment, live verification, and rollback readiness.

## 9. Cost-zero operating model

- Reuse already-connected Cloudflare and GitHub free-tier capabilities only after checking current account limits.
- “Free tier” is not unlimited; monitor actual requests, CPU, D1 operations, storage, and AI usage.
- Use small, bounded AI calls; cache deterministic outputs; avoid repeating inference for unchanged inputs.
- Prefer local Node tests and offline fixtures for routine validation.
- Keep expensive or high-volume crawling disabled by default.
- Do not use metered browser agents or paid APIs for routine prospect discovery.
- Do not upgrade, add a paid domain, purchase advertising, or activate billing.
- If a quota is exhausted, degrade gracefully to rules-based behavior or pause; never bypass limits.

## 10. Audience and marketplace growth strategy

Growth must follow supply quality and product usefulness, not vanity metrics.

### Acquisition sequence
1. Make the public site reliably accessible and explain the free/direct model.
2. Publish useful guides for advertisers and publishers, with clear calls to action.
3. Invite a small number of relevant publishers to opt in through public, appropriate channels; no unsolicited automated messages.
4. Help each publisher create a complete evidence-backed profile.
5. Recruit advertisers whose briefs match available supply.
6. Measure whether matches lead to voluntary conversations and confirmed collaborations.
7. Expand to new regions and verticals based on observed gaps.

### Content pillars
- how to find suitable advertising channels;
- how publishers can present audiences and formats honestly;
- how to prepare a useful campaign brief;
- how to assess evidence and avoid misleading metrics;
- practical guides by country, language, industry, and channel;
- case studies only when real participants give permission and results can be substantiated.

### Growth metrics
Track separately: unique genuine visitors; completed advertiser profiles; completed publisher profiles; owner-confirmed opt-ins; submitted listings; moderated/approved listings; metrics-verified listings; active, currently confirmed opportunities; useful matches; voluntary contact requests; confirmed collaborations; retention and repeat use.

Never combine prospects with approved listings or page views with active inventory. Do not publish a success rate until denominator, time window, and event definitions are clear.

## 11. Product quality scorecard

Review monthly, but report only verified measurements.

| Dimension | Metric | Required interpretation |
|---|---|---|
| Discovery | Relevant results in top 5 | Human-labeled relevance set |
| Trust | Share of listings with current evidence | Define “current” |
| Integrity | Unsupported claims detected | Include false positives and false negatives |
| Conversion | Brief-to-approved-listing match | Real, consented activity only |
| Onboarding | Profile completion | Drafts are not approved listings |
| Reliability | API success and latency | Separate API health from homepage availability |
| AI efficiency | Inference cost/quota per useful match | Include fallback and failed calls |
| Accessibility | Keyboard and assistive-technology task completion | Automated scans do not prove WCAG conformance |
| Growth | Genuine active participants | Exclude bots, test accounts, and unconfirmed prospects |

Do not invent numeric targets before a baseline exists. Set targets after measuring a stable period and documenting sample size.

## 12. Governance for AI agents

Every agent must have a written charter: name and owner; exact purpose and permitted inputs; permitted outputs/actions; prohibited actions; data access scope; model/tool and quota; human approval checkpoints; audit events; failure/rollback behavior; tests and success metric.

**Permission tiers**
- Tier 0 — read-only analysis and suggestions.
- Tier 1 — create private drafts for the user to review.
- Tier 2 — submit a user-approved internal change with recorded confirmation.
- Tier 3 — external communication or production-impacting action: disabled by default and requires explicit, specific approval at the moment of action.

No agent may grant itself permissions or silently escalate tiers.

## 13. Definition of done — mandatory evidence

A task is not completed merely because code was written or a branch preview built.

Every delivery record must state:
1. Status: completed, in progress, blocked, or waiting.
2. Exact files/PR/issue and commit SHA.
3. Tests run and actual results.
4. Environment: local, CI, preview, staging, or production.
5. Deployment ID/version where applicable.
6. Live verification performed and its limitations.
7. Data/security/privacy impact.
8. Rollback or recovery path.
9. Remaining blocker and next action.

A preview is not production. A deployment is not proof of a successful user journey. A successful health endpoint is not proof of public homepage accessibility.

## 14. Immediate prioritized backlog

Priorities are ordered by dependency and user value. Before starting each item, check whether a newer commit or issue already completed it.

| Priority | Work item | Acceptance evidence | Current status |
|---|---|---|---|
| P0 | Restore canonical public homepage through Cloudflare's existing review process | Canonical root returns normal site content; no bypass; provider mitigation status confirms resolution | Blocked by active provider interstitial |
| P0 | Reconcile current AI Campaign Brief Matcher branch | Final CI green, authorization/relevance tests, documented quota/fallback, reviewed release | In progress; branch preview exists, CI and production release not confirmed |
| P0 | Refresh source-of-truth status for main, open PRs, and production | Commit/deployment IDs and current test evidence | Required before any merge |
| P1 | Build AI Publisher Coach as a private draft-only workflow | Provenance for every factual suggestion; no invented metrics; user can reject/edit | Planned |
| P1 | Build AI Advertiser Planner | Editable structured brief; assumptions visibly marked | Planned |
| P1 | Establish human-reviewed matching evaluation set | Versioned test cases, labels, precision@5 and false-positive report | Planned |
| P1 | Complete manual accessibility journey testing | Keyboard-only and screen-reader task results on core journeys | Partially covered by automation; manual work remains |
| P2 | Add evidence freshness and moderation queue improvements | Expiry rules, reviewer traceability, reversible decisions | Planned |
| P2 | Add AI Market Radar based on aggregated, verified marketplace data | No prospect-to-inventory promotion; reproducible aggregates | Planned |
| P2 | Build consent-based collaboration checklist | Explicit bilateral consent; no autonomous messages or payments | Planned |
| P3 | Expand regional content and opt-in acquisition | Real opt-ins and approved listings, measured separately | Planned |
| P3 | Publish substantiated case studies | Participant permission and source-backed results | Planned |

## 15. Explicitly out of scope

- Paid APIs, paid AI credits, paid browser agents, domain purchases, paid advertising, and upgrades.
- Payments, wallet balances, commissions, escrow, withdrawal, paid placement, or public monetary pricing.
- Fake inventory, demo listings presented as real, fabricated metrics, or manufactured testimonials.
- Automated cold outreach, unsolicited bulk email, scraping private contact data, or submitting forms without consent.
- Autonomous deal negotiation, booking, signing, or financial commitments.
- Bypassing provider security or abuse restrictions.
- Repeating completed tests or reports without a changed commit, a new failure, or a clear reason.
- Creating large numbers of nominal agents without measurable user value.

## 16. Research and standards references

These sources inform the direction; they do not prove that the same capabilities are production-ready or suitable without adaptation.

- [IAB Tech Lab — Agentic Advertising Management Protocols (AAMP)](https://iabtechlab.com/standards/aamp-agentic-advertising-management-protocols/): standards-oriented discovery and planning workflows, including OpenProposal.
- [IAB Europe — Publisher Playbook for the Agentic Web (26 Nov 2026)](https://iabeurope.eu/knowledge_hub/publisher-playbook-for-the-agentic-web/): publisher readiness, AI access rules, governance, measurement, and a 90-day planning approach.
- [IAB Australia — Agentic Advertising Sellers Pilot FAQs](https://www.iabaustralia.com.au/local-agentic-advertising-sellers-pilot-faqs/): human approval gates, seller rules, and the difference between sandbox and production.
- [Reed Smith — AI in media planning and buying: current trends and risk considerations](https://www.reedsmith.com/articles/entertainment-media-guide-to-ai-three-years-on/ai-in-media-planning-buying-current-trends-risk-considerations/): oversight, auditability, data rights, bias, and delegated authority.

## 17. How this document is maintained

- Keep this document strategic and durable; put detailed execution logs in issues and focused technical documents.
- Update the baseline only after checking current main, branch, CI, deployment, and live evidence.
- Add a new task only if it is not already covered by an open issue, PR, roadmap item, or completed commit.
- When a task is completed, record evidence and link it; do not erase history or reintroduce it as unfinished.
- If a blocker is external, record its exact status and safe next check. Do not create speculative workarounds.
- Review priorities when user evidence, real inventory, infrastructure limits, or provider status changes.

**The measure of success is not the number of AI agents or lines of code. It is whether real advertisers and publishers can discover suitable opportunities, understand the evidence, trust the match, and choose to collaborate — safely, freely, and directly.**
