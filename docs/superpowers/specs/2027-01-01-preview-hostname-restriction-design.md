# Preview Hostname Restriction Design

**Date:** 2027-01-01  
**Status:** Approved by project owner for isolated implementation and PR; production release not authorized.

## Intent

Restrict public access to the reported Cloudflare Pages Preview project without requiring Cloudflare Zero Trust enrollment or a payment card. The production website must remain publicly accessible and unchanged.

## Goals

- Return HTTP 403 for `pinkqueenplus-ads-preview.pages.dev` and any subdomain beneath that exact hostname.
- Apply the restriction before API proxying, asset serving, sitemap generation, or listing rendering.
- Return a minimal non-cacheable response with `X-Robots-Tag: noindex, nofollow`.
- Keep `pinkqueenplus-ads-global.pages.dev`, the production Worker, D1, and other hostnames unaffected.
- Add deterministic unit tests for exact-host, preview-subdomain, case-normalization, and lookalike/production host cases.
- Build and validate through a Preview deployment only; no production deployment.

## Non-goals

- No Cloudflare Access / Zero Trust enrollment or payment method.
- No changes to Cloudflare project settings, DNS, Worker routes, secrets, D1, or production data.
- No deletion of Preview deployments or project resources.
- No merge to `main` and no Production deployment without separate explicit approval.

## Approaches

1. **Cloudflare Access:** Strong identity-gated access, but current account onboarding requests a payment card; unavailable to the owner.
2. **Build-generated Pages Worker hostname guard (selected):** Add a strict hostname check at the first point in the existing generated Worker request handler. It is free, requires no dashboard enrollment, and can be scoped to the Preview project hostname only.
3. **Static page or robots.txt restriction:** Rejected because it does not prevent access to the site or API and is not an access control.

## Design

The Pages build script generates the advanced `_worker.js`. The generated Worker will normalize the request hostname and block only the exact Preview project hostname and its dot-delimited subdomains. The check runs before all other routing. A lookalike such as `not-pinkqueenplus-ads-preview.pages.dev` must not match. The production hostname is a separate project hostname and must pass through unchanged.

The response is HTTP 403, plain text, `Cache-Control: no-store`, and `X-Robots-Tag: noindex, nofollow`. No cookies, user identity, external services, or secrets are involved.

## Constraints and release safety

- Keep changes on `security/restrict-preview-hostname` and open a Draft PR against `main`.
- Run unit tests and Pages build checks; use only a Preview deployment for live validation.
- Verify Preview returns 403 and Production homepage plus API health remain operational.
- Do not merge, deploy Production, modify production resources, or change D1.
- If the preview pipeline unexpectedly targets Production, stop and report the blocker.
