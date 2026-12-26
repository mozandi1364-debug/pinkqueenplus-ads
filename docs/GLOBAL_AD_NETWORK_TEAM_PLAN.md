# PinkQueenPlus Ads — Global Network Workstreams

Status: coordination plan for PR #306 and subsequent isolated pull requests.
Target: build an evidence-backed, global publisher and advertising-opportunity network. A discovered domain is a prospect, not a verified publisher offer or confirmed inventory.

## Team workstreams

### W1 — Discovery and source expansion
Owns source adapters and seed ingestion for websites, digital magazines, newsletters, podcasts, YouTube, Telegram, TikTok, Instagram, and other public publisher channels.
Deliverables: source registry, normalized seeds, provenance, deduplication, per-source compliance rules, reproducible batch manifests.
Acceptance: every candidate has a source URL, discovery timestamp, source type, and deduplication key; no personal-contact harvesting.

### W2 — Publisher intelligence and classification
Owns language, country/region, vertical, audience, channel type, format, and publisher-profile extraction.
Deliverables: typed schema, confidence values, evidence spans, multilingual fixtures.
Acceptance: every inferred field cites a fetched public page or is explicitly unknown/self-reported; model output never upgrades an offer to verified inventory.

### W3 — Advertising evidence and verification
Owns detection of media kits, advertise pages, sponsorship policies, rate cards, and contact/booking workflows.
Deliverables: evidence taxonomy, official-page classifier, rate-card parser, human-review queue.
Acceptance: separate (a) ad-related text, (b) official advertising page, (c) published offer/rate evidence, (d) publisher-confirmed availability, and (e) confirmed inventory. Only (d)/(e) may be represented as confirmed after auditable verification.

### W4 — Matching and marketplace intelligence
Owns advertiser-to-publisher matching by geography, language, audience, vertical, format, and budget when supplied.
Deliverables: deterministic baseline ranker, explanation records, missing-data handling, offline evaluation fixtures.
Acceptance: recommendations explain their evidence and unknowns; no guaranteed reach, sales, traffic, or performance claims.

### W5 — Data quality, safety, and scale
Owns schema validation, dedupe quality, crawl budgets, robots/terms compliance, retry policy, observability, checkpoint integrity, and scale tests.
Deliverables: quality gates, metrics, load/soak tests, data retention rules, failure reports.
Acceptance: bounded requests, per-host pacing, resumability, no bypass of access controls, and repeatable tests.

### W6 — Product integration and reporting
Owns read-only integration design for the public marketplace, admin review workflow, publisher status labels, and progress dashboards.
Deliverables: API contract, import/export contract, UI states, admin moderation flow.
Acceptance: no production Worker/D1/auth/schema writes in this phase; integration remains a reviewed PR until separately approved.

### W7 — Independent review and QA
Owns code review, security/privacy review, accessibility, browser tests, and adversarial tests for false positives.
Deliverables: review checklist, test matrix, blocking findings.
Acceptance: no merge or deployment by this workstream; report findings with reproducible evidence.

## Execution and coordination rules
1. Each workstream must produce a separate, reviewable change set or a documented research artifact. Avoid parallel edits to the same files.
2. Use separate feature branches and pull requests for independent code work; integrate only after tests and review.
3. Keep PR #306 focused on the resumable evidence-first discovery foundation. Follow-on workstreams must not destabilize it.
4. Do not modify production Cloudflare Worker/D1, credentials, authentication, public marketplace data, or branch `3d-hero-reference`.
5. Do not merge or deploy. Do not create accounts, send outreach, contact publishers, or collect personal contact data.
6. Respect robots.txt, published site terms, rate limits, and source access restrictions. Do not evade blocks, paywalls, login walls, or bot controls.
7. Never invent audience metrics, pricing, availability, contact details, or publisher consent.
8. Keep local/open-source inference optional; the pipeline must still run deterministically without a paid AI API.
9. Store only public business/publisher facts needed for discovery and matching, with provenance and a review path.

## Network metrics
Report separate counts for: raw seeds, unique candidates, successfully fetched sources, classified prospects, official advertising pages, published rate evidence, publisher-confirmed offers, and confirmed available inventory. Also report fetch coverage, robots blocks, retries, parse failures, duplicate rate, and stale records. Never combine these into one inflated "opportunity" count.

## Initial milestone sequence
- M0: finish and verify PR #306 foundation and current live pilot.
- M1: implement channel/source registry and multilingual profile schema.
- M2: strengthen advertising evidence extraction and human verification queue.
- M3: implement explainable advertiser-publisher matching with offline evaluation.
- M4: add quality/scale tests and operational reporting.
- M5: prepare a read-only product integration PR; production changes require separate explicit approval.

## Agent execution note
This file defines work packages; it does not claim that GitHub Copilot or any external coding agent has been assigned or has executed work. Agent availability and assignments must be verified in GitHub before reporting them as active.
