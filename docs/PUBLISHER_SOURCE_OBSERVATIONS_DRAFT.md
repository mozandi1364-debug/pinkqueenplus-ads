# Publisher source observations — draft design

**Status:** migration validated against the dedicated test database; Worker route remains on the research branch and is not deployed.

## Purpose

Store a small, auditable record of public webpage observations discovered by the bounded publisher-site probe. An observation is evidence that a public page contains an advertising-related signal. It is not proof of available inventory, an owner, consent, or a partnership.

## Proposed table

Migration: `migrations/20261229_publisher_source_observations.sql`

The schema stores:
- normalized public host and a sanitized public page URL (path only; query strings and fragments are stripped before persistence);
- page titles and descriptions with email addresses and phone-like strings redacted before persistence;
- observation timestamp and HTTP status;
- robots status;
- page title and description;
- a narrow evidence type and excerpt capped at 500 characters;
- a separate human review state and reviewer note.

It deliberately has no columns for email addresses, phone numbers, personal names, social handles, message content, campaign details, pricing, or listing IDs. Reviewer notes must remain factual and must not contain personal/contact information.

## Required gates before production

1. **Privacy review:** confirm the public-page excerpt and URL retention policy; do not persist query strings that contain personal data.
2. **Access control:** any future report must be admin-only and use the existing authentication/authorization gate; no public endpoint.
3. **Write boundary:** only a manually triggered, bounded task may insert observations. It must not write to `pp_listings`, accounts, messages, outreach queues, or campaigns.
4. **Rate and scope limits:** hard cap 25 domains and 175 HTTP requests per run, same-origin HTTPS only, robots policy respected, and no contact-form submission.
5. **Human review:** only a human reviewer can mark an observation relevant. That still does not verify inventory or establish consent.
6. **Consent boundary:** an actual publisher listing requires owner-initiated submission, ownership verification, and moderation under the existing publisher workflow.
7. **Production migration approval:** this migration has only been applied to the dedicated test database `pinkqueenplus-ads-test-20261224`. It has **not** been applied to the production database.

## Current implementation state

- Bounded local Node/Python discovery foundations exist.
- Redirect safety tests and a guarded read-only Worker route exist on branch `research/publisher-probe-safety-tests-20261229`.
- The Worker route is `GET /api/admin/publisher-observations`; it is not deployed. Its observation queries are SELECT-only, but the shared admin guard records rate-limit usage in `pp_rate_limits` (a separate operational write).
- No scheduled task or automated D1 observation writer exists.
- No production listings, accounts, messages, outreach queues, or campaigns were changed.
- No outreach was sent.

## Test evidence

### GitHub Actions

Workflow run: https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/52408651835

- Commit: `667bb09ccf79749f6a201ed5e23c64e44595f5dc`
- Node.js: 22.24.0
- Command: `node --test tests/probe-publisher-sites.test.mjs tests/publisher-observations.test.mjs tests/publisher-observations-admin.test.mjs`
- Result: **16 passed, 0 failed, 0 skipped**.

Coverage includes robots rules, domain/request caps, invalid/duplicate inputs, evidence-only classification, non-HTML rejection, network failures, cross-origin redirect blocking, redirect-loop bounds, admin-key enforcement, bounded read-only retrieval, invalid filters/limits, missing-table handling, URL validation, contact-field exclusion and no automatic upgrade to verified inventory.

### Cloudflare D1 test database

Migration `20261229_publisher_source_observations.sql` was applied successfully to the dedicated test database `pinkqueenplus-ads-test-20261224` (EU jurisdiction; not the production database).

Live D1 verification:
- table and both supporting indexes created;
- table columns and default review state inspected;
- valid temporary observation inserted, read back with default `needs_human_review`, then deleted;
- post-delete check confirmed zero leftover test rows;
- invalid robots status rejected by D1 CHECK constraint;
- unsupported evidence type rejected by D1 CHECK constraint;
- excerpt longer than 500 characters rejected;
- duplicate host/page/timestamp rejected by UNIQUE constraint;
- exact SELECT statements used by the proposed admin route executed successfully, including filtered and grouped-count queries.

No production database migration or production data write occurred.

## Remaining production gates

- Review the route's actual deployed authentication behavior after a separately approved deployment.
- Keep the observation writer manual and bounded; do not introduce automated crawling or contact/outreach.
- Only consider merging/deploying after a separate review of the research branch and the Cloudflare canonical-host phishing interstitial is resolved.
- Do not count page observations as publishers, available inventory, registrations, or consent.
