# PinkQueenPlus Ads

**PinkQueenPlus Ads** is an early-stage advertising marketplace designed to connect businesses with independent publishers, websites, channels, newsletters and creators.

The platform is intentionally separate from any retail storefront experience. Its purpose is to support direct advertising partnerships between advertisers and media owners.


## Explore the live platform

- **Live marketplace:** https://mozandi1364-debug.github.io/pinkqueenplus-ads/
- **Publisher opportunities:** https://mozandi1364-debug.github.io/pinkqueenplus-ads/publisher-opportunities/
- **API health:** https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/health

## Why this project may be useful

PinkQueenPlus Ads explores a lightweight, direct marketplace model for discovering independent advertising inventory across websites, social channels, newsletters, podcasts and creator media. It is built with a static web frontend, a Cloudflare Worker API and a D1 database rather than a large hosted marketplace framework.

If you are interested in open web marketplaces, creator monetisation, independent publishing, or lightweight serverless applications, please take a look. **If you find the project useful, consider giving this repository a star** — stars help other developers discover projects, but they are not endorsements or proof of product quality.

## Project status and transparency

This is an early-stage project. The public listing feed may be empty while the first real publishers join. There are no guaranteed campaign outcomes, and the platform does not currently process payments or independently measure live impressions and unique-human clicks. See [Current limitations](#current-limitations) before evaluating or contributing.

## Feedback, contributions and launch materials

Issues and constructive feedback are welcome. Useful contributions include accessibility improvements, security reviews, documentation fixes, internationalisation, testing, and ideas for responsible publisher discovery. Please do not submit private credentials, personal data, or unsolicited advertising lists in issues.

See the [Community Launch Kit](docs/COMMUNITY_LAUNCH_KIT.md) for accurate project introductions for developers, publishers and advertisers, plus a responsible outreach sequence. It is a reusable guide only; it does not mean external promotion has been sent.

## Product journeys

- **Advertisers:** browse approved publisher opportunities, filter listings and start a private conversation with a publisher.
- **Publishers:** create an account, submit a media listing for review and describe their media format, language, audience, publisher-reported reach, evidence links and proposed pricing.
- **Moderators:** review pending submissions through a separate, non-indexed moderation console.

## Architecture

- **Frontend:** static HTML, CSS and JavaScript hosted on GitHub Pages.
- **API:** Cloudflare Worker.
- **Database:** Cloudflare D1 (SQLite).
- **Authentication:** email and password accounts with server-side password hashing and expiring sessions.
- **Messaging:** authenticated conversations and private messages between listing owners and interested advertisers.

## Public routes

- '/' — homepage and account entry
- '/listings/' — approved advertising opportunities and filters
- '/advertisers/' — advertiser onboarding
- '/publishers/' — publisher onboarding
- '/trust/' — operating standards and capability disclosures
- '/about/' — platform purpose and operating model
- '/campaign-kit/' — campaign planning checklist, agreement starter and UTM link builder
- '/publisher/' — public publisher profile view, reached from a listing (noindex,follow)
- '/pricing/' — current platform fees and publisher pricing terms
- '/cookies/' — cookies and browser storage policy
- '/privacy/' — canonical privacy policy (legacy .html URL redirects)
- '/terms/' — canonical terms of service (legacy .html URL redirects)

## Private routes

- '/messages/' — authenticated conversation inbox (noindex,nofollow)
- '/campaigns/' — authenticated campaign proposal, status, delivery report, tracked-link and review workspace (noindex,nofollow)
- '/admin/' — moderator console (noindex,nofollow)

## Marketplace capabilities

- Listing discovery with category, country, media-format and language matching preferences.
- Relevance ranking uses listing completeness, evidence status, observed publisher reply history, completed campaign ratio and recency; it is a platform heuristic, not a guarantee of campaign performance.
- Filters include category, country, media format, language, numeric price range and minimum publisher-reported reach, with client-side pagination.
- An illustrative budget/CPM estimator compares gross budget-based impressions with a publisher-reported monthly audience; it does not measure available inventory or guarantee delivery.
- Public publisher profiles show platform tenure, approved listings, recorded response history, completed campaigns and participant ratings when those signals exist.
- Campaign workflow records proposal, acceptance, activation, publisher delivery report and advertiser completion; reciprocal ratings unlock after completion.
- Optional tracked redirect links count aggregate redirect requests; counts are not unique-human click metrics.
- Direct advertiser-to-publisher inquiry and private messaging for approved listings.
- Moderator review queue, user reports, account suspension/restoration and audit events.

## Current limitations

This is an early-stage marketplace. It does not provide independently verified live impressions, unique-human click measurement, automated campaign delivery, email verification, password recovery, multi-factor authentication, escrow or payment processing. Publishers can submit audience evidence, and moderators can manually mark that evidence as reviewed; this is not automated or continuous metric verification. Publisher metrics must not be presented as independently verified unless a future review process confirms them. Availability depends on real approved listings; no sample inventory or performance claims are fabricated.

The current database contains the platform schema but does not yet contain real user accounts or approved publisher listings. The marketplace therefore needs genuine publisher participation before it can demonstrate live inventory or social proof.

## License

This repository is licensed under the [MIT License](LICENSE). Third-party dependencies and assets may have separate licenses and terms.

## Deployment

- GitHub Pages: https://mozandi1364-debug.github.io/pinkqueenplus-ads/
- API health endpoint: https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/health

All public-facing repository content is maintained in English.