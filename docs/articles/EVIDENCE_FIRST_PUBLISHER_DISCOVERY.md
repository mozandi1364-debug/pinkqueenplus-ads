# Evidence-first publisher discovery: why a public page is not ad inventory

Publisher discovery looks deceptively simple: search for a media company, find its website and collect the advertising page. But that process can easily produce false positives.

A public website is not proof that the publisher currently accepts advertising. A page mentioning sponsorships may be outdated, a media kit may describe past inventory, and audience figures may be self-reported. Treating every discovered URL as an available placement creates a marketplace that looks larger than it really is.

PinkQueenPlus Ads is being built around a stricter distinction between discovery and confirmation.

## Four evidence stages

1. **Candidate** — a domain or organization worth researching. This is a lead, not a publisher approval.
2. **Discovered public page** — an accessible public page associated with the domain. It proves only that the page was found.
3. **Evidence-qualified prospect** — a page contains a specific, attributable signal relevant to advertising, sponsorship, a media kit or publisher partnerships. It still requires human review.
4. **Confirmed advertising inventory** — a publisher or authorized representative has directly confirmed that an opportunity is current and available, with its format, conditions and relevant details.

These stages should never be collapsed into one count.

## A cautious discovery workflow

A responsible discovery workflow should:

- Prefer official publisher domains and HTTPS pages.
- Respect robots.txt and site-specific crawl delays.
- Keep requests bounded by page count, response size, timeout and retry limits.
- Follow only a small number of clearly relevant, same-host advertising or media-kit links.
- Record the source URL, observation time, evidence excerpt and discovery method.
- Redact personal contact information from research exports.
- Deduplicate by normalized domain and page identity.
- Preserve retryable errors separately from permanent policy blocks.
- Require a human reviewer before a prospect is treated as a confirmed publisher.
- Never submit a form, send an email or contact a publisher automatically without explicit authorization.

## What this does not prove

Even a page that explicitly says “advertise with us” does not prove:

- That the publisher currently has available inventory.
- That an old media kit is still valid.
- That audience size or demographics are independently verified.
- That a placement will generate impressions, clicks, leads or sales.
- That a publisher has agreed to join a third-party marketplace.

Those claims require current, direct evidence and appropriate review.

## Why this matters for a marketplace

A marketplace built on inflated supply figures loses trust with both sides. Advertisers waste time pursuing unavailable opportunities, while publishers may be represented inaccurately.

A smaller set of traceable prospects is more useful than a large list of unverified domains. The goal is not to maximize a database counter; it is to help real advertisers and publishers find one another with accurate expectations.

## Current project status

PinkQueenPlus Ads is an early-stage, free global advertising discovery marketplace. Its public repository contains an evidence-first discovery workflow and a bounded 200-seed research batch. The current documented batch contains eight unique evidence-qualified domains requiring human review. They are not confirmed inventory, and no publisher outreach is implied.

The project does not process payments, commissions, wallets or escrow. Advertisers and publishers arrange any collaboration directly. The platform does not guarantee traffic, reach, sales or campaign results.

## How to contribute

Useful contributions include improving evidence provenance, tests, privacy redaction, accessibility, documentation and reproducibility. Start with the [contribution guide](../../CONTRIBUTING.md) and [community guide](../COMMUNITY.md).

- [Source repository](https://github.com/mozandi1364-debug/pinkqueenplus-ads)
- [Public roadmap](../ROADMAP.md)
- [Evidence-first discovery batch](../PUBLISHER_DISCOVERY_BATCH_2026-12-27_200_SEEDS.md)
