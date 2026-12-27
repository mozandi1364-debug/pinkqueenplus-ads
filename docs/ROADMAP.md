# PinkQueenPlus Ads — Public Roadmap

Last reviewed: 2026-12-27  
Status: Evidence-based snapshot, not a delivery promise.

This roadmap distinguishes deployed behavior from open pull requests and longer-term goals. A green check or preview deployment does not mean a change is part of the production site.

## Available now

- Public repository and GitHub Pages site.
- Static frontend with a Cloudflare Worker API and D1-backed application architecture.
- MIT-licensed source code.
- Public project documentation, contribution guidance and security reporting instructions.
- Automated CI checks for syntax, focused Node.js tests, staging authentication isolation and a read-only public-site audit.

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
- Enabling GitHub Discussions, repository topics or other repository settings where an authorized owner action is required.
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

## How to update this roadmap

Move an item to “Available now” only after the change is merged, deployed where relevant, and verified against its acceptance evidence. Link the merged PR, deployed version and test evidence. Keep blocked items visible rather than silently dropping them.
