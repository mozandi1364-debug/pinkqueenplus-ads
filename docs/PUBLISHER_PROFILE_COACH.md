# Publisher Profile Coach — First Milestone
**Date:** 2026-12-29  
**Branch:** feature/ai-campaign-brief-matching-20261229  
**Status:** Implemented on feature branch; local unit tests passed; not merged or production-deployed.

## Purpose
Help a publisher prepare a clear, accurate listing using the same core fields accepted by the existing publisher listing submission endpoint. The tool is available before registration and can be used without creating an account.

## What it does
- Checks the nine required listing fields: title, description, category, country, public business enquiry route, advertising format, language, audience context, and public HTTPS ownership/authority evidence URL.
- Gives a completeness percentage, field-by-field status, and concrete improvement suggestions.
- Flags very short descriptions, vague audience statements, invalid URL protocols, excessive field lengths, and invalid optional reach values.
- Treats website, monthly reach, and metrics evidence as optional.
- Prepares a copyable listing draft only when required fields and supplied optional URLs pass local validation.
- Labels reach as publisher-reported and unverified; a metrics evidence URL is not itself proof of verification.
- Keeps all entered values in the current browser page only. It does not call an API, use localStorage/sessionStorage, create an account, submit a listing, publish anything, or contact anyone.

## Important implementation boundary
This is the first local, deterministic milestone of the planned AI Publisher Coach. It is not a generative AI feature yet and does not call a model. This is intentional: it provides useful profile guidance without spending Workers AI quota or transmitting publisher information. A future model-assisted step must be separately budgeted, privacy-reviewed, opt-in, source-grounded, and draft-only.

## Safety and evidence rules
- A readiness score measures required-field completeness only. It is not an approval, trust score, ownership verification, metrics verification, or likelihood of commercial success.
- A public evidence URL is only a review starting point; a human must inspect it.
- Do not invent audience size, engagement, inventory, results, demographics, endorsements, or performance claims.
- Sensitive personal traits must not be inferred or used for targeting.
- Do not enter credentials or private analytics links.
- The draft uses only facts supplied by the publisher and does not include the ownership evidence URL as public listing copy.

## Tests
The publisher coach unit tests cover complete profiles, missing required fields, invalid protocols, vague audience statements, unsupported-claim avoidance, and optional metrics. The Pages regression test checks that the page remains noindex and local-only. GitHub Actions run 52572310101 (run #2) completed successfully for commit 87735425ed3747458bd02ff27bd06ecbfab86955: 11/11 tests passed, syntax checks passed, static Pages build completed, and the output check confirmed both coach assets were included while artifacts/ remained excluded. This is branch CI evidence, not production verification.

## Release status
- Feature branch only.
- No production database writes or Worker changes.
- No external messages or contacts.
- No production deployment.
- No PR opened.

## CI isolation
A branch-scoped GitHub Actions workflow at .github/workflows/publisher-coach-tests.yml runs only on pushes to this feature branch. It validates syntax, runs the publisher coach/matching/Pages regression tests, builds the static Pages output, and confirms that the coach assets are included while internal artifacts remain excluded. It has read-only repository permissions and does not access production data or send external messages.

## Structured opportunity export — second milestone
The coach now also creates a machine-readable pinkqueenplus.opportunity/1.0 draft record from the publisher's entered fields. The JSON is displayed locally and can be copied without submitting it.

The record separates:
- publisher-declared profile facts;
- opportunity description and declared format;
- availability state (not_confirmed);
- ownership and metrics evidence states;
- publisher confirmation, moderation and contact-permission controls;
- the zero-cost marketplace policy.

It deliberately has no price, currency, rate, budget, fee or online-payment fields. It does not mark inventory available, authorize advertiser contact, verify ownership/metrics, create a listing, or publish anything. This is a PinkQueenPlus internal interoperable draft shape inspired by the structured-offer approach in IAB Tech Lab OpenProposal; it is not represented as an OpenProposal-conformant implementation.

The branch CI now tests the structured record and verifies the new module is included in the static build.


## Draft-fit preview and advertiser-matching eligibility gate — third milestone
The coach now offers an optional local comparison between the publisher's structured draft and a campaign brief (maximum 320 characters). The first version uses exact token overlap only; it is not semantic AI, a recommendation ranking, or an availability check. The result shows matched and unmatched terms and keeps evidence caveats visible.

A separate `evaluateOpportunityEligibility()` gate now requires all of the following before a structured opportunity can be considered eligible for advertiser matching:
- opportunity status is explicitly approved;
- a current moderation status is explicitly approved;
- publisher ownership/authority review is approved;
- the publisher explicitly confirms current availability;
- advertiser contact is explicitly authorized;
- automated publication remains disabled;
- the free-marketplace policy is intact (no online payments or commissions).

The gate fails closed and returns human-readable reasons for every missing condition. Draft records generated by the coach therefore remain ineligible. A positive unit test uses a synthetic approved fixture solely to test the gate; it is not a real publisher or listing.

This is still not wired into the live marketplace listing query or production matching API. The gate is a reusable policy module and its use by any server-side matching path remains a separate integration task. The local browser preview does not contact the server or persist records.

The approach follows the general principle of structured seller proposals and buyer-brief evaluation described by IAB Tech Lab's OpenProposal 1.0, while remaining a smaller internal schema rather than claiming OpenProposal conformance:
https://iabtechlab.com/openproposal-v1-brings-structure-to-agents-buying-and-selling-media/

New tests cover draft rejection, explicit approval/consent requirements, and a positive fully-approved fixture. The feature branch CI includes these tests and verifies the module is shipped in the static build.


## Milestone 4 — Publisher availability lifecycle

- Added an additive migration with a fail-closed `unconfirmed` default. Existing listings are not silently treated as available.
- Publisher-only authenticated endpoint: `POST /api/listings/:id/availability`, with `action: confirm` or `action: withdraw`.
- Confirmation is allowed only for the authenticated owner of an active, ownership-verified listing; confirmation expires after 20 days.
- Withdrawal clears the confirmation and expiry immediately.
- Every successful confirmation/withdrawal creates an audit event.
- Public listing browse, listing detail, ordinary matching and semantic matching require confirmed availability whose expiry is still in the future.
- Expired/unavailable listing vectors are eligible for stale-vector cleanup.
- No scheduled reminder job is introduced in this milestone; reminder delivery requires a separately reviewed, consent-safe workflow.
- Migration and Worker changes remain on this feature branch and are not applied to production D1 or deployed.
- Migration file: `migrations/20261229_publisher_availability_lifecycle.sql`; apply only after the release gate and production D1 compatibility review.


## Milestone 5 — consent-safe in-app availability reminders

- The authenticated `/api/my/listings` response now includes the listing's ownership-review state so the UI only offers availability controls after the listing is active and ownership-verified.
- The publisher's private submissions panel derives a reminder from the server-recorded confirmation and expiry timestamps.
- A reminder appears only during days 16–19 of the 20-day confirmation period. Expired confirmations are clearly identified and can be reconfirmed by the owner.
- Renewal requires an explicit publisher button click and reuses the existing owner-authorized availability endpoint.
- No scheduled job, email, SMS, Telegram message, push notification, background send, notification preference, or external contact is created. The reminder calculation is local presentation logic and does not write data.
- The helper fails closed for missing/invalid timestamps and unconfirmed/unavailable listings.
- Tests cover the day 16–19 window, early/expired states, invalid records, and the private ownership-state response.
- This is an in-app reminder milestone only. Any future external notification requires separate consent, preference controls, rate limits, delivery auditing, and explicit release review.
- Feature-branch only; no production migration, deployment, or live user data change.
