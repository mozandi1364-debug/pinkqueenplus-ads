# Publisher Coach — Isolated Release Slice

**Branch:** `release/publisher-coach-isolated-20261230`  
**Base:** `main` at `79343f3d000572b856b2e36ceaa487cee5f4dd04`  
**Scope:** private, local-only publisher profile preparation tool.  
**Status:** isolated development slice; not merged or deployed.

## Included files

- `publisher-coach/index.html` — static browser interface.
- `publisher-coach.mjs` — required-field completeness and draft helper.
- `publisher-opportunity.mjs` — structured draft record serializer.
- `opportunity-fit.mjs` — exact-term draft fit preview and fail-closed eligibility helper.
- Three focused test files for these modules.

The page imports only these three local modules. No production Worker, D1 migration, API endpoint, account flow, listing submission, contact send, or payment capability is included.

## Privacy and truthfulness boundaries

- User entries remain in the current browser page only; no local or session storage is used.
- The page does not submit the draft or contact the publisher/advertiser.
- Evidence URLs and audience figures are declared inputs, not verified claims.
- The readiness score measures required-field completeness only.
- The opportunity record defaults to unconfirmed and is not eligible for real marketplace matching.
- The exact-term fit preview is not semantic AI and does not approve or publish a listing.

## Validation

The branch workflow runs module syntax checks, the three focused test files, and the existing static Pages build. It verifies that the coach route and all imported modules are present in `dist`, and checks that the page does not use fetch, localStorage or sessionStorage.

## Release boundary

This branch is based directly on `main`, rather than the 116-commit feature branch. It contains only the isolated Publisher Coach files and its dedicated validation workflow plus this document. It is not a PR and is not deployed. A later PR must still be checked for repository automation triggers and reviewed before merging.
