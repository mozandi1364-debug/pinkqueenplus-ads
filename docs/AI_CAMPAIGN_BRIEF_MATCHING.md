# AI Campaign Matcher — implementation and release notes

## User capability
Advertisers can describe an advertising campaign in plain language (up to 320 characters), optionally add exact contextual terms, and preview eligible publisher opportunities. The brief is normalized and converted into at most eight bounded phrases; the multilingual embedding model compares those phrases with approved publisher listing context.

## Matching safety
- Explicit category, country, language, media format and minimum monthly reach are hard constraints in both rules-only and semantic matching.
- Hard constraints are applied in SQL with bound parameters and rechecked in application code before ranking or inference.
- Semantic similarity can rank only listings that satisfy every explicitly selected constraint.
- Only active, owner-verified, publisher-confirmed and unexpired listings are eligible.
- Sensitive personal-attribute targeting remains blocked by existing validation.
- Daily AI inference allowance and existing rate limits remain enforced; unavailable inference falls back to explainable rules.
- Results remain read-only: no campaign creation, publisher contact, message, ad placement or payment is initiated.
- Empty inventory returns no matches; no demo or fabricated publisher is inserted.

## Validation
CI covers bounded phrase parsing, multilingual inference fallback, hard-filter SQL parameterization, exact hard-constraint enforcement, and route-level ordering. Live publisher match quality cannot be claimed until real publishers have opted in, passed verification and confirmed current availability.

## Deployment boundary
Code changes are prepared on a branch and reviewed through CI and Pages preview. No production Worker deployment, production D1 migration, or external communication is performed as part of this change.
