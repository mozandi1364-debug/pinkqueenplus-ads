# Publisher source observations — draft design

**Status:** research-only proposal; not applied to D1; not wired to the Worker; not production-ready.

## Purpose

Store a small, auditable record of public webpage observations discovered by the bounded publisher-site probe. An observation is evidence that a public page contains an advertising-related signal. It is not proof of available inventory, an owner, consent, or a partnership.

## Proposed table

Migration draft: `migrations/20261229_publisher_source_observations.sql`

The schema stores:
- normalized public host and exact public page URL;
- observation timestamp and HTTP status;
- robots status;
- page title and description;
- a narrow evidence type and excerpt capped at 500 characters;
- a separate human review state and reviewer note.

It deliberately has no columns for email addresses, phone numbers, personal names, social handles, message content, campaign details, pricing, or listing IDs. Reviewer notes must remain factual and must not contain personal/contact information.

## Required gates before implementation

1. **Privacy review:** confirm the public-page excerpt and URL retention policy; do not persist query strings that contain personal data.
2. **Access control:** any future report must be admin-only and use the existing authentication/authorization gate; no public endpoint.
3. **Write boundary:** only a manually triggered, bounded task may insert observations. It must not write to `pp_listings`, accounts, messages, outreach queues, or campaigns.
4. **Rate and scope limits:** hard cap 25 domains and 175 HTTP requests per run, same-origin HTTPS only, robots policy respected, and no contact-form submission.
5. **Human review:** only a human reviewer can mark an observation relevant. That still does not verify inventory or establish consent.
6. **Consent boundary:** an actual publisher listing requires owner-initiated submission, ownership verification, and moderation under the existing publisher workflow.
7. **Migration approval:** review SQL against the live D1 schema and obtain explicit approval before applying it. This draft must not be run as part of Pages deployment.

## Current implementation state

- Bounded local Node/Python discovery foundations exist.
- Redirect safety tests were added on branch `research/publisher-probe-safety-tests-20261229`.
- This schema is only a draft. No Worker handler, scheduled task, D1 write path, admin report, or production migration has been implemented.
- No production data was read or written for this draft. No external site was crawled. No outreach was sent.

## Acceptance checks for a future PR

- SQL applies to a disposable local/test D1 database and can be rolled back by dropping only this new table and its indexes.
- Unauthenticated requests cannot read or write observations.
- A bounded run cannot exceed the declared domain/request budgets.
- Cross-origin redirects, robots disallow, and redirect loops are blocked.
- A candidate observation can never auto-create a listing or count as an opt-in.
- Logs and reports contain no personal contact data.


## Local SQLite validation — 2026-12-29

The exact SQL text in this draft was executed in an isolated in-memory SQLite database (SQLite 3.46.1), not in Cloudflare D1. The schema created successfully and these checks passed:

- default review state is `needs_human_review`;
- invalid robots status is rejected;
- unsupported evidence type is rejected;
- evidence excerpts longer than 500 characters are rejected;
- duplicate host/page/timestamp observations are rejected;
- schema contains no email, phone, listing ID, or consent field.

This validates basic SQLite syntax and the listed constraints only. It does **not** establish compatibility with the live D1 database, Worker integration, admin authorization, or production readiness. No D1 migration was applied.


## Read-only admin endpoint draft (2026-12-29)

The research branch now contains a guarded read-only Worker route:

- `GET /api/admin/publisher-observations`
- Optional `review_status` filter, restricted to the five schema enum values.
- Optional `limit`, integer 1–100 (default 50).
- Uses the existing `/api/admin/*` rate-limit and `X-Admin-Key` guard.
- Returns page-level observations and review-status counts only.
- Does not create, update, approve, contact, or publish records.
- Returns a generic HTTP 503 if the draft observations table is absent; the migration remains unapplied.

Four integration tests were added for authorization, bounded read-only retrieval, invalid filters/limits, and the missing-table response. The test file and route were re-fetched from GitHub to verify their committed contents. They have **not** been executed in this environment, and no CI run is associated with the push commit. Therefore the endpoint is implementation-in-progress, not verified or production-ready.

Before any merge or deployment: execute the tests in a safe CI context; review the migration for D1 compatibility; apply it only after explicit production-migration approval; then verify the route using a non-production D1 database and an admin credential. No production D1 operation was performed.
