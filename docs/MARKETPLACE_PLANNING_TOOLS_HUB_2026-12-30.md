# Marketplace Planning Tools Hub — Isolated Release Slice

**Branch:** `release/marketplace-tools-hub-20261230`  
**Base:** `main` at `79343f3d000572b856b2e36ceaa487cee5f4dd04`  
**Status:** combined static development slice; not merged or deployed.

## Purpose

Provide one clear entry point for the two independently tested, local-only planning tools:
- Publisher Coach at `/publisher-coach/`
- Advertiser Planner at `/advertiser-planner/`
- Hub at `/tools/`

Both tool pages link back to the hub. No cross-tool data transfer is implemented. Users must decide themselves whether to copy and share information.

## Included behavior

- Publisher Coach checks profile completeness and prepares an unconfirmed structured opportunity draft.
- Advertiser Planner prepares an editable campaign brief from advertiser-supplied information.
- The hub explains each tool's role and privacy/accuracy boundaries.
- All pages are static and noindex/nofollow.
- No network API, production Worker, D1, account, storage, listing publication, campaign creation, inventory reservation, contact send, or payment behavior is introduced.

## Accuracy and privacy limits

Publisher profile completeness is not ownership verification. Opportunity drafts are not approved or eligible real listings. Advertiser brief suggestions are deterministic, not generative AI, and advertiser inputs are not independently verified. The sensitive-language guard is a basic keyword check, not a complete semantic classifier. Both tools keep user input in the active page only; clipboard copy is an explicit user action.

## CI gates

The branch-specific workflow:
1. Checks syntax of all local modules.
2. Runs all four focused regression test files.
3. Builds the static Pages output.
4. Verifies the hub, Publisher Coach and Advertiser Planner routes and their imported modules exist in `dist`.
5. Checks the two tool pages for fetch, localStorage and sessionStorage use.

## Release boundary

This branch is based directly on `main`, not the large feature branch. It includes the two tool slices, their tests, the combined hub, navigation links, a dedicated workflow and this document. It does not contain matching Worker changes, availability migrations or production data changes. It is not a PR and is not deployed. A later PR must be checked for repository automation triggers before opening.
