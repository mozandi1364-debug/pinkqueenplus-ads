# PinkQueenPlus Ads — Public Roadmap

Last reviewed: 2026-12-27  
Status: Evidence-based snapshot, not a delivery promise.  
Latest main commit: `5a9f9ea70dd75cfacbd5f6fc015aaaff78413265`.

This roadmap distinguishes deployed behavior from open pull requests and longer-term goals. A green check or preview deployment does not mean a change is part of the production site.

## Available now

- Public repository and GitHub Pages site.
- Static frontend with a Cloudflare Worker API and D1-backed application architecture.
- MIT-licensed source code.
- Public project documentation, contribution guidance, security reporting instructions and a Code of Conduct.
- Published Master Document 5 (remaining work) and an expanded organic GitHub/community growth plan.
- Automated CI checks for syntax, focused Node.js tests, staging authentication isolation and a read-only public-site audit.
- Read-only SEO audit fetched all 20 previously deployed sitemap pages successfully; no title, description or canonical metadata issues and no dynamic-loading placeholders were detected. After the new content merge, the GitHub Pages deployment artifact contains 21 sitemap URLs including the new guide; the post-deploy live audit is being rerun. These checks do not prove Google indexing or rankings.
- Main-branch checks for the latest commit are still running; report their results only after they complete. MFA and two-account isolation checks may be skipped on a main-branch push and must not be represented as passed by that run.

The availability of a public page does not mean every account, listing or campaign journey is production-ready. Check the live site and current limitations before relying on a workflow.

## In progress — open pull requests

| Work | Status | Acceptance required |
|---|---|---|
| Vectorize semantic matching | [PR #315](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/315) draft | Review namespace isolation, D1 lifecycle migration and fallback; prove live indexing and retrieval with an approved listing before production activation. |
| Same-host publisher advertising-page discovery | [PR #331](https://github.com/mozandi1364-debug/pinkqueenplus-ads/pull/331) merged | Follows up to four explicit same-host HTTPS advertising/media-kit pages per domain with robots checks, crawl pacing, bounded retries and evidence provenance. |


PR #314 (pretty listing URL fallback), PR #317 (resumable, evidence-first 200-domain discovery), and PR #331 (bounded same-host HTTPS follow-up of explicit advertising/media-kit pages) are merged. PRs #318, #320, #322 and #323 delivered Master Document 5, README/roadmap/community-growth documentation and follow-up status corrections. PR #324 added the Community Guide, structured feedback form and community launch resources. Open PRs and their previews are not production features until merged and deployed with live verification.

## Blocked or requiring maintainer decision

- Production merge and deployment of the open pull requests.
- Any production database writes, Worker configuration changes or paid service activation.
- Repository settings task [#327](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/327): apply accurate topics, set homepage after live verification, configure a professional social preview and enable GitHub Discussions only when moderation capacity exists. The current connected GitHub tools do not expose repository-settings write actions.
- Publisher outreach, third-party form submission or invitations; explicit owner approval and publisher consent are required.
- Promotion of any discovery prospect to confirmed advertising inventory; current, direct publisher evidence and human review are required.

## Planned

1. Verify interactive user journeys on desktop and mobile; Issue [#321](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/321) tracks real product screenshots and a short demo walkthrough. The new free-business-promotion guide is deployed; a post-deploy 21-page SEO audit is the next verification.
2. Complete the beginner-friendly accessibility and documentation audits in Issues [#325](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/325) and [#326](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/326).
3. Human-review the eight evidence-qualified publisher prospects without contacting them.
4. Resolve PR #316 conflicts and continue bounded, deduplicated discovery only after evidence quality is reviewed.
5. Demonstrate end-to-end Vectorize retrieval only after approved-listing test data, the D1 lifecycle migration and an approved Worker deployment are available.
6. Apply repository topics/homepage/social preview and decide on Discussions through owner settings task #327.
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
