# PinkQueenPlus Ads

**PinkQueenPlus Ads** is an early-stage advertising marketplace designed to connect businesses with independent publishers, websites, channels, newsletters and creators.

The platform is intentionally separate from any retail storefront experience. Its purpose is to support direct advertising partnerships between advertisers and media owners.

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
- '/pricing/' — current platform fees and publisher pricing terms
- '/cookies/' — cookies and browser storage policy
- '/privacy.html' — privacy policy
- '/terms.html' — terms of service

## Private routes

- '/messages/' — authenticated conversation inbox (noindex,nofollow)
- '/admin/' — moderator console (noindex,nofollow)

## Marketplace capabilities

- Listing discovery with category, country, media-format and language matching preferences.
- Relevance ordering based on listing completeness, submitted evidence and recency; this is a platform heuristic, not a guarantee of campaign performance.
- An illustrative impression estimator based only on a user-entered budget and CPM; it does not measure or guarantee delivery.
- Direct advertiser-to-publisher inquiry and private messaging for approved listings.
- Moderator review queue, user reports, account suspension/restoration and audit events.

## Current limitations

This is an early-stage marketplace. It does not currently provide live impression/click tracking, automated campaign delivery, email verification, password recovery, multi-factor authentication or payment processing. Publishers can submit audience evidence, and moderators can manually mark that evidence as reviewed; this is not automated or continuous metric verification. Publisher metrics must not be presented as independently verified unless a future review process confirms them. Availability depends on real approved listings; no sample inventory or performance claims are fabricated.

The current database contains the platform schema but does not yet contain real user accounts or approved publisher listings. The marketplace therefore needs genuine publisher participation before it can demonstrate live inventory or social proof.

## Deployment

- GitHub Pages: https://mozandi1364-debug.github.io/pinkqueenplus-ads/
- API health endpoint: https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/health

All public-facing repository content is maintained in English.