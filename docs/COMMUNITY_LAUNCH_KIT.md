# PinkQueenPlus Ads — Community Launch Kit

This is a set of factual, reusable drafts for introducing the project to relevant communities. Adapt each post to the community's rules and current discussion. Do not paste the same promotional text everywhere, and do not ask strangers to star the repository.

## Core facts to keep consistent

- PinkQueenPlus Ads is an early-stage, free global advertising discovery marketplace.
- It aims to help advertisers discover websites, creators, social channels, newsletters and publishers.
- Advertisers and publishers arrange collaborations directly; the platform does not process payments or commissions.
- A discovered page or evidence-qualified prospect is not confirmed advertising inventory.
- The project does not guarantee traffic, reach, sales or campaign outcomes.
- The current documented discovery batch has eight evidence-qualified domains awaiting human review; none are confirmed inventory.
- The live product and some user journeys still need independent testing.

## Short introduction

PinkQueenPlus Ads is an early-stage open-source project exploring a free global marketplace for discovering advertising opportunities across websites, creators, social channels, newsletters and publishers.

We're building around evidence-first discovery: finding a public page is not the same as confirming available ad inventory. The project keeps candidates, discovered pages, evidence-qualified prospects and confirmed inventory separate, and avoids fabricated publisher counts or audience claims.

The marketplace is intended to remain free, with advertisers and publishers arranging any collaboration directly. No payments, commissions or guaranteed campaign outcomes.

Repository: https://github.com/mozandi1364-debug/pinkqueenplus-ads

## Technical discussion post — developer communities

**Title:** Building an evidence-first publisher discovery pipeline: why URL discovery is not inventory verification

I'm working on PinkQueenPlus Ads, an early-stage open-source project for discovering advertising opportunities across independent publishers and creators.

One engineering problem we've been working through is how to avoid overstating what a crawler has actually established. A discovered domain is only a candidate. A public page is only evidence that a page exists. Even an advertising or media-kit page still needs human review before it can be treated as a current opportunity.

The repository documents a bounded discovery workflow with official-domain checks, robots.txt compliance, same-host advertising-page follow-up, evidence excerpts, privacy redaction, deduplication and resumable processing.

The current research batch is intentionally modest: eight unique evidence-qualified domains awaiting human review, not confirmed inventory. No publisher outreach is performed by the workflow.

I'd value technical feedback on the evidence model, reproducibility, privacy safeguards and how to make the review process clearer.

Code and methodology: https://github.com/mozandi1364-debug/pinkqueenplus-ads

Post only where project showcases are allowed and the topic is relevant. Tailor it to the ongoing discussion; do not mass-post.

## Product feedback post — founder/startup communities

**Title:** Exploring a free marketplace for discovering independent advertising publishers — looking for product feedback

I'm building PinkQueenPlus Ads, an early-stage project exploring how advertisers can discover independent websites, creators, social channels, newsletters and publishers in one place.

The product is designed to keep participation free and let advertisers and publishers arrange collaborations directly. It does not process payments or promise campaign results.

The biggest product question is trust: how should a marketplace clearly show the difference between a discovered publisher, a prospect with public advertising evidence and a publisher who has confirmed current inventory?

I'd appreciate feedback from people who buy or sell sponsorships, manage creator channels or operate independent media. I'm looking for product critique, not endorsements or promotional stars.

Project: https://github.com/mozandi1364-debug/pinkqueenplus-ads

Share only in communities where founder/product feedback posts are explicitly allowed.

## Hacker News / Show HN draft

**Title:** Show HN: PinkQueenPlus Ads — evidence-first discovery for a free advertising marketplace

**Body:**

PinkQueenPlus Ads is an early-stage project exploring a free global marketplace for discovering websites, creators, social channels, newsletters and publishers.

The technical problem we're focusing on is evidence quality. A crawler finding a domain or a public media-kit page does not mean advertising inventory is currently available. We separate candidates, discovered pages, evidence-qualified prospects and confirmed inventory, and require human review before a prospect can be treated as confirmed.

The repository documents a bounded, resumable discovery workflow with robots.txt checks, same-host advertising-page follow-up, evidence excerpts, privacy redaction and deduplication.

This is early-stage software, not a mature marketplace. The current batch has eight evidence-qualified domains awaiting human review; none are confirmed inventory. The public user journey still needs testing.

I'd welcome critique of the evidence model, privacy design and marketplace workflow.

https://github.com/mozandi1364-debug/pinkqueenplus-ads

Use the Show HN format only after confirming a genuinely usable public demo and checking the current Show HN guidelines. If the demo is not working, do not publish this draft as a Show HN post.


## Free global distribution paths — verified rules, not automatic submissions

Use these channels selectively. A link being free to submit does not guarantee approval, featuring, traffic or users. No account is created and no post is published by this repository documentation.

- **GitHub:** keep issues focused, maintain beginner-friendly tasks, welcome outside pull requests, and invite developers to contribute through the repository's issue tracker. Do not buy or exchange stars.
- **Product Hunt:** launch submission is free, but requires a personal account and a usable product page with real screenshots/gallery assets. New accounts may need to wait one week before posting. PinkQueenPlus Ads should wait until the public experience is reliably usable and the demo can be tested end to end. Never buy votes. Official guidance: https://help.producthunt.com/en/articles/17734646-8-launch-faq-and-myths and https://help.producthunt.com/en/articles/481909-how-can-i-get-access-to-post
- **DEV Community:** publish a genuinely useful engineering article (for example, evidence-first publisher discovery, robots compliance or privacy-safe deduplication), not a promotional advert. DEV requires disclosure for AI-assisted/generated posts and says AI-generated articles must not promote a business or program. Human review and authorship are essential. https://dev.to/guidelines-for-ai-assisted-articles-on-dev
- **Hacker News:** do not submit a Show HN yet. Its current notice says Show HNs are temporarily restricted while the community addresses low-quality submissions; participate genuinely first and re-check the rules before any later submission. https://news.ycombinator.com/showlim
- **Reddit and founder communities:** only contribute to threads where project feedback/showcases are explicitly allowed; answer questions with useful technical detail and disclose affiliation. Do not cross-post identical promotion or send unsolicited DMs.
- **Open-source directories and newsletters:** verify each directory's current free tier, submission terms, moderation rules and whether a backlink is mandatory before listing. Reject paid priority, paid placement or reciprocal-link requirements.

## AI coding agents on GitHub — access limitation

GitHub Copilot cloud coding-agent assignment is available on paid Copilot plans according to GitHub's current documentation. The repository can prepare well-scoped issues and PR acceptance criteria, but maintainers must verify that the Copilot agent option is actually available in their GitHub account before assigning work. Do not describe an issue assigned to a human, a workflow run, or an agent roster row as an AI agent execution. Official docs: https://docs.github.com/en/copilot/how-tos/copilot-on-github/use-copilot-agents/overview

## Publishing checklist

- [ ] Read the target community's rules and recent posts.
- [ ] Confirm the public demo works from a clean browser session.
- [ ] Tailor the post to a relevant question or technical discussion.
- [ ] State the early-stage status and limitations.
- [ ] Use current, verified metrics only.
- [ ] Do not ask for stars, follows, votes or artificial engagement.
- [ ] Do not mass-post, scrape members or send unsolicited direct messages.
- [ ] Reply to substantive feedback and record actionable issues.
- [ ] Publish a follow-up only when there is a real improvement or useful finding.

## Channels to consider — not automatically posted

- Hacker News: only when a working demo and a genuine Show HN contribution are ready.
- Reddit: only in relevant subreddits whose current rules permit project showcases or feedback requests.
- Dev.to: publish a technical article with reproducible details, not a generic advertisement.
- Cloudflare and JavaScript communities: participate in relevant technical threads and ask focused questions.
- LinkedIn: share actual product milestones and learning, without fabricated traction.
- The project's own social channels: use for real release notes and behind-the-scenes progress, not repetitive star requests.

No posts or external messages are sent by this document. Publishing requires the appropriate account access and must respect each community's rules.
