# PinkQueenPlus Ads — First Marketplace Launch Plan

Status: operational launch plan; no customer outreach has been sent and no user data has been imported.

## The first measurable win

Do not launch every country and category at once. Start with one narrow pilot segment, prove that advertisers can find relevant publisher inventory, then expand. The public promise remains simple: basic advertiser and publisher listings are free; outcomes are not guaranteed.

### Pilot definition

- Supply side: recruit 10 real publishers with permission to list their public advertising opportunities.
- Demand side: recruit 5 real small businesses with a free ad listing.
- First liquidity test: at least 3 advertiser briefs receive 2 or more relevant publisher suggestions.
- Geography: one city/region chosen from actual early signups; expand only when there is enough active inventory.
- Categories: start with the two categories most represented by real signups, not an invented global taxonomy.

## Product loop

1. **Publisher submits an opportunity.** Minimum fields: display name, channel type, public channel URL, country, city/region, category, placement format and contact preference. Reach and audience metrics are optional and visibly marked self-reported unless verified.
2. **Moderation checks the listing.** Validate URL and ownership signals, reject prohibited or misleading content, and keep the listing pending until approved.
3. **Advertiser submits a free ad brief.** Minimum fields: business/campaign name, ad text, category, target location/scope, language and optional destination URL. No payment details are requested.
4. **Pinky creates a draft plan.** It explains the matching reasons, evidence quality, geographic fit and missing information. It must not claim that a publisher has booked, seen, or agreed to run an ad.
5. **Human approval creates an introduction.** No automatic contact, booking, publication or campaign execution until a human approves the exact plan and the relevant publisher has consented.
6. **Results are measured honestly.** Report only validated impressions, landing views, outbound clicks and confirmed leads. Keep estimates separate from observed events; never invent reach or sales.
7. **Close the loop.** Ask both parties whether the match was relevant, record response status, and use that feedback to improve future ranking.

## First seven days

| Day | Action | Evidence of completion |
|---|---|---|
| 1 | Pick one pilot geography and two categories based on reachable prospects. | Written pilot scope |
| 2 | Build a list of 20 prospective publishers from public business/community channels. | Prospect list with source URLs |
| 3 | Send 10 individually personalized invitations; respect opt-outs. | Sent log and replies |
| 4 | Invite the next 10 and offer assisted listing setup with permission. | Sent log and replies |
| 5 | Approve the first genuine publisher listings after moderation. | Active listing IDs |
| 6 | Invite 10 relevant businesses to submit a free advertiser brief. | Sent log and submissions |
| 7 | Run the first matching plans, manually review them, and record whether each match is relevant. | Match review and pilot metrics |

## Invitation copy

### Publisher invitation

Hello — I'm building PinkQueenPlus Ads, a free marketplace where businesses can discover advertising opportunities on websites, social channels, newsletters and podcasts. We're inviting a small first group of publishers. Basic listings are free. You control your listing and whether you want to hear from advertisers. We do not promise traffic or earnings. If you'd like, I can help prepare your first listing using information you approve.

### Advertiser invitation

Hello — PinkQueenPlus Ads helps businesses discover relevant advertising opportunities by category, audience language and location. You can create a basic advertiser listing for free. We can prepare a campaign plan and show relevant publisher suggestions; any placement is discussed and approved directly by both sides. We do not guarantee views, leads or sales.

## Trust and anti-spam rules

- Never scrape and republish a business's listing, images, metrics or contact details without permission.
- Never create fake users, fake publishers, fake reviews, fake impressions or fabricated case studies.
- Do not bulk-message people. Personalize invitations, identify the source of the contact, and stop on request.
- Do not expose private contact details in public listings.
- Keep a moderation queue and a report/block path before opening public submissions widely.
- Clearly label sponsored placements and self-reported metrics.
- Keep free listing genuinely free; do not add hidden fees, wallet balances, commissions or simulated payments.

## Launch dashboard — minimum metrics

- Approved active publisher listings, by category and coarse geography.
- Advertiser briefs submitted and approved.
- Share of briefs with at least two relevant publisher suggestions.
- Publisher response rate and median response time.
- Match acceptance rate by both sides.
- Validated impressions, landing views, outbound clicks and confirmed leads (only when instrumented).
- Reports, rejected listings, opt-outs and unresolved moderation items.

## Release gates

Do not call the marketplace live until all of these are true:

1. Advertiser and publisher forms save to the authenticated backend.
2. Ownership checks prevent one user from editing another user's records.
3. Public pages expose only approved fields from active listings.
4. Moderation, reporting and deletion paths work.
5. Campaign plans are persisted with immutable versions and approvals.
6. Matching uses real approved publisher records, not sample fixtures.
7. Measurement events are deduplicated and validated.
8. End-to-end tests pass against a non-production test environment.
9. Production deployment is explicitly approved and health-checked.

## Current implementation boundary

The current Pinky Intelligence browser page is a synthetic-data prototype. It does not yet save ads, persist publisher listings, contact anyone, publish placements or read the production D1 database. This plan is a launch operating procedure, not proof that those capabilities are already live.
