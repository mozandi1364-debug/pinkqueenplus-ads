# Advertiser Planner — Isolated Release Slice

**Branch:** `release/advertiser-planner-isolated-20261230`  
**Base:** `main` at `79343f3d000572b856b2e36ceaa487cee5f4dd04`  
**Status:** isolated development slice; not merged or deployed.

## Included files

- `advertiser-planner/index.html` — private static browser interface.
- `advertiser-planner.mjs` — deterministic brief analysis and draft generation.
- `tests/advertiser-planner.test.mjs` — focused regression tests.
- `.github/workflows/advertiser-planner-release-slice.yml` — isolated syntax, test, build and static-route checks.

## Behavior and boundaries

The planner collects an advertiser's stated goal and offering, with optional geography, language, non-sensitive audience context, formats, timing and measurement ideas. It produces clarification questions, suggestions and an editable plain-text brief.

- This milestone is deterministic logic, not generative AI.
- No network/API calls, account creation, storage, campaign creation, inventory reservation or publisher contact.
- No prices, budgets, currencies, payments, commissions or booking fields.
- Sensitive personal-attribute targeting terms are rejected by the current bounded keyword guard; this is a basic guard, not a complete semantic privacy classifier.
- Draft details are advertiser-supplied and not independently verified. Suggestions do not guarantee results.
- The user chooses whether and with whom to share the copied draft.

## Validation

The dedicated workflow checks module syntax, runs the planner's regression tests, builds the existing static Pages output, and verifies that the planner route and module exist in `dist`. It also checks that the page does not use fetch, localStorage or sessionStorage.

## Release boundary

This branch is based directly on `main`, not the large intelligent-matching feature branch. It contains only the planner page, its deterministic module, its test, its dedicated workflow and this document. It is not a PR and is not deployed. A later PR must be reviewed for repository automation triggers before opening.
