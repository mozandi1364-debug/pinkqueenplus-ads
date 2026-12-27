# PinkQueenPlus Ads — Public Roadmap

Last reviewed: 2026-12-27  
Status: Evidence-based snapshot, not a delivery promise.  
Latest main commit: `7a27579ee94e6b27e26a90ff4feeb270c285b524`.

This roadmap distinguishes deployed behavior from open pull requests and longer-term goals. A green check or preview deployment does not mean a change is part of the production site.

## Available now

- Public repository and GitHub Pages site.
- Static frontend with a Cloudflare Worker API and D1-backed application architecture.
- MIT-licensed source code.
- Public project documentation, contribution guidance, security reporting instructions and a Code of Conduct.
- Published Master Document 5 (remaining work) and an expanded organic GitHub/community growth plan.
- Automated CI checks for syntax, focused Node.js tests, staging authentication isolation and a read-only public-site audit.
- Latest main-commit checks: CI, account UI, read-only marketing audit, monitor and build/deploy completed successfully; Cloudflare Pages preview deployment completed successfully. MFA and two-account isolation checks were skipped on the main-branch push and must not be represented as passed by that run.

The availability of a public page does not mean every account, listing or campaign journey is production-ready. Check the live site and current limitations before relying on a workflow.

## In progress — open pull requests

| Work | Status | Acceptance required |
|---|---|---|
| Pretty listing URLs on GitHub Pages | PR #314 open | Merge only after maintainer review; then test real listing URLs, refresh/deep links and invalid IDs on the deployed site. |
| Vectorize semantic matching | PR #315 open | Review namespace isolation and fallback; prove live indexing and query retrieval with an approved listing before calling it operational. |
| Same-host publisher advertising-page discovery | PR #316 open | Review robots compliance, bounded fetches, retry behavior and evidence provenance. |
| Resumable 200-domain evidence-first discovery | PR #317 open | Review privacy redaction, checkpoints, deduplication and the evidence batch before integration. |
| Master Document 5 and GitHub community improvements | PR #318 open | Review and integrate the remaining-work document and community/README improvements. |

Open PRs and their previews are not production features until merged and deployed with live verification.

## Blocked or requiring maintainer decision

- Production merge and deployment of the open pull requests.
- Any production database writes, Worker configuration changes or paid service activation.
- Enabling GitHub Discussions, applying repository topics or changing repository homepage/metadata where the current GitHub connection does not expose the required repository-administration write action.
- Publisher outreach, third-party form submission or invitations; explicit owner approval and publisher consent are required.
- Promotion of any discovery prospect to confirmed advertising inventory; current, direct publisher evidence and human review are required.

## Planned

1. Verify the public demo on desktop and mobile, and replace README imagery only with real, privacy-safe product screenshots.
2. Add a concise, reproducible developer quick-start and architecture explanation.
3. Review open issues, apply accurate labels and identify a small number of genuinely actionable newcomer tasks.
4. Human-review the evidence-qualified publisher prospects without contacting them.
5. Continue bounded, deduplicated discovery only after the current discovery PR is reviewed and integrated.
6. Demonstrate end-to-end Vectorize retrieval only after approved-listing test data and owner-approved integration are available.
7. Recruit real publishers and advertisers through consent-based participation, then verify the first genuine collaboration.

## Product and trust constraints

- The marketplace remains free. Do not add public prices, currencies, paid placement, fees, commissions, payment processing, wallets or escrow.
- Advertisers and publishers arrange any collaboration directly.
- A candidate, discovered page or evidence-qualified prospect is not confirmed advertising inventory.
- Do not fabricate users, listings, traffic, audience metrics, campaign outcomes, contributors or GitHub engagement.
- Do not contact publishers or submit external forms without explicit owner approval.
- Do not merge or deploy production changes without the required maintainer approval.

## Community growth

See [GitHub Visibility and Organic Community Growth Plan](GITHUB_VISIBILITY_AND_STARS_PLAN.md) for the long-term ambition (up to 50,000 organic stars and 25,000 genuine community supporters), staged checkpoints, ethical growth rules and measurement definitions. These are targets, not current metrics or guarantees.

## How to update this roadmap

Move an item to “Available now” only after the change is merged, deployed where relevant, and verified against its acceptance evidence. Link the merged PR, deployed version and test evidence. Keep blocked items visible rather than silently dropping them.
