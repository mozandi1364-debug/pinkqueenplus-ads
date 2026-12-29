# Isolated Publisher Opportunity → Matching Gate

**Date:** 2026-12-30  
**Status:** isolated implementation and regression tests; not merged or deployed.

## Purpose

This adapter is the narrow boundary between a structured publisher opportunity and the existing deterministic matching engine. It does not publish listings or contact publishers/advertisers.

## Fail-closed requirements

A candidate is withheld unless all existing opportunity eligibility checks pass, ownership/authority evidence is present with a dated human review, moderation has a valid ISO review timestamp, and publisher-confirmed availability has a dated confirmation followed by a later unexpired expiry. Ownership and metrics evidence URLs must use HTTPS and cannot embed credentials. A reach value is treated as verified only when its verification label is accompanied by a dated verification timestamp and HTTPS evidence URL; otherwise it is excluded from reach scoring. Advertiser criteria are validated first and every explicitly selected category, country, language, any one of the publisher-declared formats, and verified-reach floor remains a hard constraint. The selected format is carried into the explainable match factors. Eligible previews also return matched/unmatched factor details and an explicit caveat that the weighted rule score is not a probability or performance guarantee. Publisher-reported, unverified reach is clearly labelled and is not used to satisfy a minimum-reach requirement.

Publisher-reported reach is never converted to verified reach. If metrics are not verified, the matcher receives a numeric reach of zero and a provenance label of `publisher_reported_not_verified`; it cannot satisfy a minimum reach constraint.

## Data minimization

The output contains an opaque candidate ID and fields required by the existing matching engine only. It does not include publisher contact routes, owner IDs, email addresses, private evidence contents, or credentials. The function only prepares a local match-preview object; it does not persist, publish, reserve, send, or contact.

## Test command

```sh
node --check opportunity-match-gate.mjs
node --test tests/opportunity-match-gate.test.mjs
```

## Release boundary

This branch is based on `main`, isolated from the large AI feature branch. Passing tests do not mean the feature is merged, deployed, connected to production D1, or populated with real approved inventory. A positive fixture is synthetic test data only.
