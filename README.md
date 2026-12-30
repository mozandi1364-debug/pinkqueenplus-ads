# PinkQueenPlus Ads

**PinkQueenPlus Ads** is an early-stage, free global advertising marketplace designed to help businesses discover independent publishers, websites, social channels, newsletters, podcasts and creators.

Its purpose is to support direct advertising conversations and partnerships between advertisers and media owners. It is not a retail storefront.

## Project principles

- Marketplace discovery, accounts and listing submissions are free.
- The platform does not sell advertising placements, display placement prices, charge commissions, offer paid visibility or upgrades, or process payments.
- Advertisers and publishers discuss and arrange any partnership directly and independently.
- Only genuine publisher submissions that pass moderation may appear as approved listings.
- Research leads are not confirmed inventory, and an empty public feed must never be filled with fabricated listings, users, activity or performance claims.
- Publisher-reported audience figures are labelled as self-reported. Evidence review is not independent measurement or a guarantee of campaign delivery.
- No campaign outcome, reach, ranking, enquiry or sale is guaranteed.
- No unsolicited outreach is sent on behalf of users.

## Current service links

- **Pages preview:** https://pinkqueenplus-ads-preview.pages.dev/
- **Public trust standards:** https://pinkqueenplus-ads-preview.pages.dev/trust/
- **Service status:** https://pinkqueenplus-ads-preview.pages.dev/status/
- **API health:** https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/health

The Pages preview homepage is currently subject to a Cloudflare Trust & Safety restriction and may display an interstitial. The trust and status routes and API health endpoint are separate checks; their availability does not mean the homepage restriction is resolved.

## Product journeys

- **Advertisers:** discover approved publisher opportunities and start a private conversation about a listing.
- **Publishers:** create an account, submit a media listing for moderation and describe its format, language, audience and supporting evidence.
- **Both:** prepare clear briefs and publisher profiles before sharing information themselves.
- **Moderators:** review submissions and user reports through a separate, non-indexed moderation interface.

## Technology

- Static HTML, CSS and JavaScript frontend.
- Cloudflare Pages hosting and same-origin Pages Functions/API routing.
- Cloudflare Worker API and D1 database.
- Password hashing, expiring sessions and rate limits for sensitive actions.
- Email verification and password recovery flows are implemented; successful use depends on outbound email delivery.
- Time-based authenticator MFA (TOTP) is available for users who enroll it; it is not automatically enabled for every account.

## Transparency and limitations

This is an early-stage marketplace. The database schema and application workflows do not imply that real users, approved publishers, advertising inventory or active partnerships exist. Availability depends on genuine publisher participation and moderation.

The platform does not independently measure live impressions, unique-human clicks or campaign outcomes. Submitted evidence may be reviewed manually, but this is not continuous or automated metric verification. Email verification and password recovery depend on successful delivery by the configured outbound email bridge. TOTP multi-factor authentication is available to accounts that complete enrollment. Local planning tools prepare drafts in the user's browser; they do not create campaigns, reserve inventory, upload entries or contact anyone.

The platform does not provide escrow, wallet balances, commissions, withdrawals or payment processing. There are no placement prices or paid tiers.

## Contributing

Issues and constructive contributions are welcome, especially accessibility improvements, security reviews, documentation fixes, testing and responsible publisher-discovery research. Do not submit credentials, private personal data or unsolicited advertising lists in issues.

## License

This repository is licensed under the [MIT License](LICENSE). Third-party dependencies and assets may have separate licenses and terms.

All public-facing repository documentation is maintained in English.
