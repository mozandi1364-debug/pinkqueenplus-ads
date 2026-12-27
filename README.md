# PinkQueenPlus Ads

**A free global advertising discovery marketplace for advertisers, publishers and independent creators.**

PinkQueenPlus Ads is an early-stage open-source project exploring how advertisers can discover websites, social channels, newsletters, podcasts and creator-led media, while publishers can present their advertising opportunities.

- **Canonical live website:** https://pinkqueenplus-ads-preview.pages.dev/
- **Repository:** https://github.com/mozandi1364-debug/pinkqueenplus-ads
- **API health:** https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/health
- **License:** MIT

> **Project status:** Early stage. The marketplace needs real publishers and advertisers to participate. The existence of a discovered public page does not mean that advertising inventory, availability or audience metrics have been confirmed.

## Why this project exists

Finding relevant independent media and creator channels is fragmented. PinkQueenPlus Ads aims to make discovery and direct introductions easier through a simple, global marketplace model.

The platform is designed around:
- Advertisers discovering relevant publisher opportunities.
- Publishers presenting their websites and media channels.
- Direct advertiser–publisher communication and independent collaboration.
- Clear separation between public discovery, human review and confirmed inventory.

## Free by design

- Browsing and basic marketplace participation are intended to remain free.
- Advertisers and publishers arrange collaborations directly with one another.
- The platform does not process payments, commissions, escrow, wallets or withdrawals.
- Public listings must not display prices, currencies or payment requests.
- No campaign outcome, traffic, sales, reach or ranking is guaranteed.

## Explore

- [Open the live marketplace](https://pinkqueenplus-ads-preview.pages.dev/)
- [Browse listings](https://pinkqueenplus-ads-preview.pages.dev/listings/)
- [For advertisers](https://pinkqueenplus-ads-preview.pages.dev/advertisers/)
- [For publishers](https://pinkqueenplus-ads-preview.pages.dev/publishers/)
- [Trust and operating standards](https://pinkqueenplus-ads-preview.pages.dev/trust/)
- [Privacy policy](https://pinkqueenplus-ads-preview.pages.dev/privacy/)
- [Terms of service](https://pinkqueenplus-ads-preview.pages.dev/terms/)

Check the live site before relying on any particular flow; routes and capabilities may change during development.

## Current capabilities and limitations

The codebase includes a static web frontend, a Cloudflare Worker API and a Cloudflare D1 database. The product has been developed around account access, publisher listing workflows, moderation, discovery and private advertiser–publisher communication.

The live marketplace may have no approved listings. Do not interpret research candidates, discovered pages, evidence-qualified prospects or database agent/task records as real publishers, confirmed advertising inventory or independently running AI agents.

The platform does not currently establish independently verified live impressions, unique-human clicks, automated campaign delivery, guaranteed results or payment processing. Publisher-provided audience figures must be treated as self-reported unless a documented review explicitly establishes otherwise. Some user journeys remain incomplete and require real-user testing.

## Architecture

- **Frontend:** static HTML, CSS and JavaScript.
- **API:** Cloudflare Worker.
- **Database:** Cloudflare D1 (SQLite).
- **Hosting:** Cloudflare Pages public site at https://pinkqueenplus-ads-preview.pages.dev/; the old GitHub Pages URL remains a legacy mirror and is not the canonical address.
- **AI/search:** optional semantic and discovery components are under development; production end-to-end capability must be verified before being described as active.

See the repository source and current deployment checks for implementation details. Do not assume that an open pull request or preview deployment is part of the production site.

## Join the community — make your first contribution in 10 minutes

You do not need to be an experienced developer. Choose one small, real action:

- **Publisher or creator:** review the [publisher onboarding page](https://pinkqueenplus-ads-preview.pages.dev/publishers/) and tell us whether the next step is clear.
- **Advertiser:** review the [advertiser page](https://pinkqueenplus-ads-preview.pages.dev/advertisers/) and tell us what you need before contacting a publisher.
- **Mobile or accessibility tester:** report one confusing step, broken link or accessibility issue.
- **Developer:** choose a scoped task from [good first issues](https://github.com/mozandi1364-debug/pinkqueenplus-ads/contribute).
- **Documentation helper:** suggest one factual correction or clearer explanation.

**Start here: [Your first 10-minute contribution](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/348).** You can comment “I want to help” and name your role; a maintainer can help you choose a small next step.

Publishers can also go directly to [publisher onboarding](https://pinkqueenplus-ads-preview.pages.dev/publishers/). Please submit only your own publication and truthful information.


1. Read the [Community Guide](docs/COMMUNITY.md) and [Code of Conduct](CODE_OF_CONDUCT.md).
2. Check [open issues](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues) and choose a task with clear acceptance criteria.
3. For beginner-friendly tasks, see [good first issues](https://github.com/mozandi1364-debug/pinkqueenplus-ads/contribute), including [real product screenshots](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/321), [accessibility testing](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/325) and [documentation link QA](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/326).
4. Before coding, read [CONTRIBUTING.md](CONTRIBUTING.md) and the [Development Guide](docs/DEVELOPMENT.md).
5. Share feedback through a [community question or idea](https://github.com/mozandi1364-debug/pinkqueenplus-ads/issues/new/choose).

Please do not create duplicate issues or send unsolicited promotional messages.

## Resources

- [Where to advertise your business for free](resources/free-advertising-for-small-business/) — a practical, evidence-based guide to organic promotion and publisher collaboration.

## Developer documentation

- [Community Guide](docs/COMMUNITY.md) — how to participate, ask questions and share feedback.
- [Community launch kit](docs/COMMUNITY_LAUNCH_KIT.md) — factual, tailored post drafts and publishing safeguards.
- [Evidence-first discovery article](docs/articles/EVIDENCE_FIRST_PUBLISHER_DISCOVERY.md) — methodology and evidence-quality principles.
- [Public roadmap](docs/ROADMAP.md) — available work, open PRs, blockers and planned milestones.
- [Development guide](docs/DEVELOPMENT.md) — prerequisites, static build, focused tests and local preview limitations.
- [GitHub visibility and organic community growth](docs/GITHUB_VISIBILITY_AND_STARS_PLAN.md) — staged global community goals and ethical growth practices.

## Contributing

Contributions are welcome, especially:
- Accessibility and mobile usability improvements.
- Reproducible bug reports and automated tests.
- Documentation and developer onboarding.
- Security and privacy reviews.
- Performance and maintainability improvements.

Before opening a pull request:
1. Read [CONTRIBUTING.md](CONTRIBUTING.md).
2. Search existing issues and pull requests.
3. Explain the problem and keep the change focused.
4. Include tests and screenshots where useful.
5. State what was tested and what remains unverified.

Please do not publish secrets, private personal data, fabricated listings, testimonials, traffic figures or campaign outcomes.

## Project principles

- Evidence before claims.
- Human review before treating a prospect as confirmed inventory.
- Privacy-aware, bounded discovery.
- No fabricated users, publishers, metrics, reviews or results.
- No paid promotion or artificial GitHub engagement.
- No production changes without the required maintainer approval.

## Quick start for contributors

```bash
git clone https://github.com/mozandi1364-debug/pinkqueenplus-ads.git
cd pinkqueenplus-ads
node --version
npm run build:pages
```

The command builds the static Pages output into `dist/`. It does not start the Worker, D1 database or authenticated application services. See the [Development Guide](docs/DEVELOPMENT.md) for focused tests and local preview instructions.

## License

This project is available under the [MIT License](LICENSE). Third-party dependencies and assets may have separate licenses and terms.
