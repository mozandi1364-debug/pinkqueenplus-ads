# Development Guide

## Prerequisites

- Git.
- Node.js 22 or newer (the CI workflow uses Node.js 22).
- A terminal and a code editor.

The repository's root `package.json` currently defines a build script and no npm runtime dependencies. Do not run `npm install` expecting it to install an application framework.

## Get the source

```bash
git clone https://github.com/mozandi1364-debug/pinkqueenplus-ads.git
cd pinkqueenplus-ads
```

For a contribution, create a focused branch from the current default branch rather than committing directly to `main`.

## Build the static Pages output

```bash
node --version
npm run build:pages
```

The build script writes the generated static site to `dist/` by default. It removes and recreates that output directory on each run; do not store source files there.

To choose another output directory or site origin:

```bash
PAGES_OUTPUT_DIR=dist PAGES_SITE_URL=https://example.pages.dev npm run build:pages
```

Use the actual preview or production origin appropriate to the deployment you are testing. The example domain above is a placeholder, not a PinkQueenPlus Ads deployment.

## Run the focused CI test suite

The repository's CI workflow uses Node's built-in test runner. To run the same focused suite locally:

```bash
node --check worker.js
node --check auth/totp.mjs
node --check matching.mjs
node --check campaigns/operator.mjs
node --check campaigns/ai-drafts.mjs
node --test tests/geographic-campaign-operator.test.mjs tests/campaign-ai-drafts.test.mjs tests/auth-email-flows.test.mjs tests/pages-build-seo.test.mjs tests/trust-capabilities.test.mjs tests/public-routes.test.mjs tests/production-health-check.test.mjs tests/matching.test.mjs tests/semantic-matching.test.mjs tests/totp-mfa.test.mjs tests/pages-cookie-proxy.test.mjs
node --test tests/marketing-seo-audit.test.mjs
```

The pull-request CI also runs staging authentication-isolation and MFA end-to-end checks against the configured staging API. Those checks require the repository's CI environment and cannot be considered locally passed merely because the static build succeeds.

## Preview the generated static files

After a successful build, serve `dist/` with any local static HTTP server. For example, if Python 3 is installed:

```bash
python3 -m http.server 8000 --directory dist
```

Then open `http://localhost:8000/`.

This is a static frontend preview only. It does not start the Cloudflare Worker, D1 database, authentication backend or other production services. Do not use real credentials or assume that account and campaign flows are isolated local test data.

## Contribution checklist

- Read [CONTRIBUTING.md](../CONTRIBUTING.md) and [SECURITY.md](../SECURITY.md).
- Never commit secrets, personal data or private publisher evidence.
- Keep discovery evidence and confirmed inventory separate.
- Do not add public pricing, currencies, paid placement or payment-processing flows.
- Describe exactly which tests ran and what remains unverified.
- Do not merge or deploy production changes without maintainer approval.
