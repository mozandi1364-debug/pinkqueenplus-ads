# Publisher Opt-in Operations Template

**Purpose:** Reusable, draft-only workflow for the first-20 publisher pilot.
**Visibility warning:** This file is in a public repository. It is a blank process template, NOT the private prospect ledger. Never add personal contact details, private correspondence, consent evidence, or non-public commercial terms here.
**Execution boundary:** No email, DM, form submission, account creation, listing creation, or production data write is authorized by this template.

## 1. Individual invitation — draft only

**Subject:** Invitation to review a free publisher onboarding option

Hello [Publisher/Team],

I found your official page about [advertising / sponsorship / partnership opportunity] and wanted to introduce PinkQueenPlus Ads, a free global marketplace intended to help advertisers and publishers connect directly.

If this is relevant to your organization, you can review the publisher information and decide whether to register voluntarily:
https://pinkqueenplus-ads-preview.pages.dev/publishers/

Registration is optional. We do not claim to represent your organization, publish an offer on your behalf, or verify your inventory without your authorization and evidence. Any advertising arrangement would be discussed directly between the publisher and advertiser.

If this is not relevant, no action is needed and we will not follow up.

Regards,
PinkQueenPlus Ads

**Before any use:** A human must verify the official business contact route, the publisher's contact preferences, applicable anti-spam/privacy rules, and whether a one-to-one invitation is permitted. Personalize only from the publisher's own public business information. Do not send automatically, do not bulk-send, and record an objection/do-not-contact request immediately.

## 2. Short follow-up — draft only

**Subject:** Re: Invitation to review a free publisher onboarding option

Hello [Publisher/Team],

I am following up once on the invitation below in case it is relevant. If you are not interested or prefer no further contact, please let us know; we will respect that and close the record.

Publisher information: https://pinkqueenplus-ads-preview.pages.dev/publishers/

Regards,
PinkQueenPlus Ads

**Use only if permitted and appropriate. One follow-up maximum.** No response means no consent and no partnership.

## 3. Private ledger schema — keep outside this public repository

Create and maintain the actual ledger only in a genuinely private, access-controlled location. Do not store it in this public repository, public issues, public pull requests, or public project boards. Keep only the minimum business-level data needed.

Suggested columns:

| Field | Allowed values / meaning |
|---|---|
| prospect_id | Non-identifying internal ID |
| organization_name | Public business/organization name |
| official_source_url | Official source page |
| source_checked_at | UTC timestamp |
| source_status | pending / relevant-evidence / expired / inconclusive |
| contact_route_type | official business form / role inbox / no permitted route / unknown |
| permission_review | not-reviewed / permitted / prohibited / unclear |
| invitation_status | not-drafted / draft-ready / human-approved / sent-with-proof / not-sent |
| do_not_contact | true / false |
| response_status | no-response / declined / interested / clarification |
| explicit_opt_in | not-received / received |
| consent_evidence_ref | Private evidence reference; never public URL if access is restricted |
| representative_authority | unverified / verified / insufficient |
| inventory_status | unverified / publisher-evidenced / unavailable |
| formats | Only formats explicitly confirmed by publisher |
| availability_status | unverified / publisher-confirmed / unavailable |
| evidence_checked_at | UTC timestamp |
| evidence_expires_at | UTC timestamp or blank |
| listing_status | not-submitted / owner-submitted / moderation-pending / approved / rejected |
| collaboration_status | unconfirmed / directly-confirmed / closed |
| last_action_at | UTC timestamp |
| next_action | Human task only; no automated send |
| notes | Minimal, factual, non-sensitive business notes |

Never treat a source page, invitation, reply expressing curiosity, or directory profile as explicit opt-in. Consent must come from an authorized representative. A listing is countable only after owner submission/authorization and moderation approval.

## 4. Funnel definitions

Report each stage separately; do not combine or inflate counts:

1. **Research prospects:** distinct organizations with a source record.
2. **Evidence-qualified sources:** official pages with relevant, current advertising/partnership evidence.
3. **Permission-reviewed:** contact route and applicable rules reviewed by a human.
4. **Invitations sent:** only individually sent messages with verifiable send evidence.
5. **Explicit opt-ins:** affirmative consent from an authorized representative, with private evidence.
6. **Owner-submitted listings:** submitted by the publisher or an authorized representative.
7. **Moderation-approved listings:** passed the platform's actual moderation.
8. **Confirmed collaborations:** directly confirmed by both parties.

A blank or unknown value is not a positive result. No response is not consent. Do not invent inventory, audience metrics, availability, or commercial terms. PinkQueenPlus Ads itself remains free; do not add platform fees, prices, currencies, or paid-service claims.

## 5. Current pilot boundary (2026-12-29)

The source recheck recorded 18 pages with visible advertising/partnership evidence, one expired domain, and one inconclusive extraction. Those are research findings only. This template does not convert any prospect into a contacted publisher, opt-in, listing, or partner.
