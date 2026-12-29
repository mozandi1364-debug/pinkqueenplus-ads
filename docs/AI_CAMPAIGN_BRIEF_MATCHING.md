# AI Campaign Brief Matching — 2026-12-29

## Product idea

Let an advertiser describe a campaign in ordinary language instead of having to know the marketplace's exact category, media-format and audience taxonomy. PinkQueenPlus Ads converts that short brief into bounded contextual phrases and sends them to the existing multilingual semantic matching preview. The model compares the advertiser's intent with approved publisher listing text, then combines semantic relevance with explainable structured criteria.

## User experience

- Advertiser writes up to 320 characters describing the product, market, language, channel and relevant business context.
- Optional structured fields (category, country, language, format and minimum declared reach) can narrow the results.
- The UI converts the brief into at most eight phrases, each at most 40 characters, without inventing category, country, audience or performance claims.
- A non-empty brief automatically selects the existing semantic preview. If inference is unavailable or the bounded daily allowance is exhausted, the API returns its existing explainable rules-only fallback.
- Results retain factor explanations, publisher-declared metrics labels and reach-overlap/no-guarantee caveats.

## Guardrails

- Uses the existing Cloudflare Workers AI multilingual embedding model and current strict semantic request/estimated-Neuron budget; no paid external AI API was introduced.
- Existing advertiser/both-role authorization and request rate limits remain in force.
- Existing validation rejects sensitive personal-attribute targeting terms.
- Only active, publicly approved publisher listings are eligible; no sample or fabricated listings are shown.
- The feature is read-only. It does not create campaigns, send messages, contact publishers, publish listings, place ads, or initiate payments.
- Empty inventory produces an honest empty state; it is not disguised with examples.

## Engineering changes

- Added `matching-brief.mjs` with bounded phrase extraction.
- Added `tests/matching-brief.test.mjs` for empty input, normal phrase, multi-phrase, maximum length and phrase-count bounds.
- Updated `matching/index.html` with a plain-language brief field and automatic semantic-mode selection.
- Fixed an existing trailing-dot JavaScript syntax error in the matching result status assignment.
- Added the new module syntax check and unit test to the CI workflow.
- Added a build guard ensuring internal `artifacts/` research files are excluded from the Pages output. The research files remain in GitHub; they are not deleted.

## Validation and release status

- Local Node syntax check of the new module: passed.
- Local Node unit test for phrase bounds: passed.
- Inline matching-page JavaScript compile check: passed.
- GitHub read-back verified the new UI, helper module, tests and CI references.
- Cloudflare Pages Preview deployment for branch `feature/ai-campaign-brief-matching-20261229`: build/deploy stages must be checked before declaring Preview complete.
- Not merged to `main`; no production deployment or real-user matching test is claimed.
- No production data was changed and no outbound communication was sent.

## Follow-up hardening — 2026-12-29

A source review found two input-normalization issues in the first implementation: whitespace escapes were not being collapsed as intended, and optional comma-separated keywords could consume the eight-term limit before the main natural-language brief was included. Both are corrected on the feature branch.

- Campaign briefs now normalize all whitespace runs before phrase splitting.
- Natural-language brief phrases are prioritized; optional manual keywords are appended, deduplicated, and bounded to eight total terms.
- Regression tests cover newline/tab normalization, phrase bounds, deduplication, and brief-first ordering.
- Local Node syntax and unit tests passed for the exact updated helper/test logic. GitHub Actions CI has not yet been run for this branch; no PR was opened, no merge or production deployment occurred.
