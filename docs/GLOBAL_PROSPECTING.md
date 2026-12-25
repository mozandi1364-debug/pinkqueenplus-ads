# Global Prospecting Foundation

## Objective
Find genuine small and newer businesses that may benefit from listing their own advertising opportunities or discovering publishers on PinkQueenPlus Ads. Initial markets: India, China, Singapore, Vietnam, Malaysia and Indonesia.

## Patterns from successful open-source projects
This design borrows architectural patterns, not copied source code:
- [OpenOutreach](https://github.com/eracle/OpenOutreach) (Apache-2.0): separate discovery, qualification, enrichment, copywriting and sending; provide a written reason for each lead; keep producer/consumer contracts explicit; make paid enrichment a deliberate gate. Its GitHub API reported 4,119 stars when checked.
- [Twenty](https://github.com/twentyhq/twenty): structured company records and a traceable relationship pipeline. Its GitHub API reported 62,657 stars when checked.
- [listmonk](https://github.com/knadh/listmonk) (AGPL-3.0): campaign discipline, suppression and mailing-list hygiene. Its GitHub API reported 24,824 stars when checked. PinkQueenPlus does not copy or embed listmonk.

Star counts are a snapshot, not an endorsement or a guarantee of product quality. Licences must be reviewed before any source code is reused. This implementation is original and imports no third-party source.

## Public discovery sources for the six markets
These are starting points for research, not blanket permission to contact listed organisations.

| Market | Source | Use |
|---|---|---|
| India | https://www.startupindia.gov.in/ | Startup ecosystem discovery |
| India | https://msh.meity.gov.in/network/startup | Sector-led startup discovery |
| China | https://www.chinasme.cn/ | SME ecosystem and service resources |
| China | https://www.gsxt.gov.cn/ | Named-company registry verification; no personal-data harvesting |
| Singapore | https://www.startupsg.gov.sg/directory/ | Startup directory and sector discovery |
| Singapore | https://www.bizsg.gov.sg/ | Business support and market context |
| Vietnam | https://innovation.invietnam.vn/danh-ba/ | Startup and innovation ecosystem directory |
| Vietnam | https://congthongtin.bssc.vn/ | Startup programme participant discovery |
| Malaysia | https://www.mystartup.gov.my/ | Startup discovery by state and industry |
| Malaysia | https://smecorp.gov.my/ | SME ecosystem programmes |
| Indonesia | https://startup.id/ | Startup and digital economy directory |
| Indonesia | https://ecosystem.sweefinstitute.org/indonesia/directory/ | Regional ecosystem directory |

## Workflow
1. Discover a company from a public directory or user-submitted source.
2. Record company website, directory source URL, observation date and a short factual evidence excerpt.
3. Deduplicate by country + normalized website host.
4. Score only evidence completeness and recency. A high score means human review, not verified advertising demand or permission.
5. Verify the business and whether its website is relevant to the marketplace.
6. Only a business-confirmed, explicitly opted-in contact may be handed to the existing email-specialist workflow. A public email address alone is not consent.
7. Existing email specialists prepare the draft. Existing jurisdiction, suppression and individual human-approval gates still apply.
8. Invite the business to register and publish its own listing. Agents never create or publish listings for a business.

## Data minimization and safety
- Do not scrape personal addresses, social profiles, phone numbers or owner names.
- Prospect candidate objects deliberately exclude email and phone fields.
- No paid enrichment, paid LLM calls, TinyFish dataset creation, bulk email or automatic dispatch.
- Respect opt-outs, bounces and complaints. Never re-add suppressed contacts.
- Do not infer language from nationality. Market language hints are search aids only; recipient language must be explicitly stated or verified from business-controlled website content.
- Do not infer company size, revenue, solvency, advertising intent or expected results from directory presence.
- Local legal review is required before any marketing outreach. This module does not make a legal determination.
- This module does not write to marketplace listing tables or publish inventory.

## Current implementation boundary
outreach/prospecting.mjs provides pure validation, evidence scoring, deduplication, handoff gating and self-service invitation rules. It is an additive foundation. It does not crawl websites, contact businesses, create prospect database rows, send email, or publish listings. Those operations must be integrated and tested separately.

## Production inventory snapshot — 25 December 2026

- Domain candidates in D1: 10,000.
- Prospect candidates: 18.
- These records are research candidates for human review, not confirmed publishers, opt-in contacts or approved listings.
- Production users, approved listings and campaigns: 0.
- No outreach emails were sent. A public business email address is not treated as consent; a prospect can only enter the sending workflow after an explicit permission basis, suppression checks, jurisdiction review and human approval.
