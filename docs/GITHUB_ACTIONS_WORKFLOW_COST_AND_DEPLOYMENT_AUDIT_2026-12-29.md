# GitHub Actions Workflow Cost and Deployment-Path Audit — 2026-12-29

## Scope and method

Read-only review of the workflow files on `main` on 2026-12-29. This audit records trigger overlap, public-site target inconsistency, recurring execution frequency, and workflows capable of writing to production. No workflow was run, disabled, edited, or merged as part of this review.

## Findings

### 1. Two SEO audit paths target different site origins

- `.github/workflows/ci.yml` runs `MarketingReadOnlyAudit` for pull requests and main pushes, targeting `https://pinkqueenplus-ads-preview.pages.dev/`.
- `.github/workflows/marketing-audit.yml` separately runs on a weekly schedule and manual dispatch, targeting the legacy GitHub Pages origin `https://mozandi1364-debug.github.io/pinkqueenplus-ads/`.
- Both use `scripts/marketing-seo-audit.mjs` and upload an artifact named `pinkqueenplus-marketing-seo-audit`.

**Risk:** the scheduled audit can report on a different deployment/origin from the canonical Cloudflare Pages project. It is not evidence that the Cloudflare Pages canonical host is healthy.

**Safe next step:** choose one canonical audit target and retain a separate explicitly-labelled legacy-origin check only if GitHub Pages is intentionally still supported. Do not silently fall back between hosts.

### 2. Browser checks still include the legacy GitHub Pages deployment

- `.github/workflows/playwright.yml` uses the PR preview hostname for pull requests, but tests `https://mozandi1364-debug.github.io/pinkqueenplus-ads/` on non-PR events.
- `.github/workflows/browser-quality-smoke.yml` tests the same GitHub Pages URL as its homepage target and separately resolves/tests the Cloudflare Pages production alias.

**Risk:** two deployment surfaces remain in automated browser checks. A passing GitHub Pages smoke test does not prove that the Cloudflare Pages canonical site is publicly accessible.

**Safe next step:** label each target explicitly in reports; decide whether the GitHub Pages target is a required fallback or obsolete. Do not remove it until the repository's deployment configuration and rollback plan are verified.

### 3. Production health monitor runs every 15 minutes

- `.github/workflows/production-health-monitor.yml` has `schedule: "*/15 * * * *"`, a push-to-main trigger, and manual dispatch.
- It runs production API/database/authorization/public-route checks and may open/update or close a production incident issue.

**Risk:** up to 96 scheduled workflow runs per day, in addition to push/manual runs. This consumes GitHub Actions minutes and repeatedly exercises production endpoints. It does not currently prove homepage-root availability while the Cloudflare phishing interstitial is active unless that root check is explicitly part of the script.

**Safe next step:** inspect the exact checks and observed incident history before reducing frequency. A lower frequency must preserve prompt detection for API/database incidents. No schedule change made.

### 4. Production candidate importer is write-capable

- `.github/workflows/tranco-candidates-import.yml` runs a production importer on pushes to `main` when its watched files change, and on manual dispatch.
- The import job receives `HIVE_ADMIN_KEY` and the production Worker URL. Its input default is 10,000 domains, with a stated maximum of 1,000,000.

**Risk:** this is not a read-only discovery workflow; it can write candidate records to the production API/D1. A code/configuration push to watched paths can start the import job automatically.

**Safe next step:** require a deliberate manual approval gate and a conservative explicit batch limit before any production import. Do not dispatch it as part of this audit.

### 5. PR-triggered Project Oasis discovery has external network activity

- `.github/workflows/project-oasis-discovery-batch.yml` triggers on matching pull requests and can fan out to four parallel discovery partitions.
- It performs bounded public-site requests and uploads evidence/checkpoint artifacts.

**Risk:** a qualifying PR can start a multi-partition external crawl even though it does not write production D1. This can consume Actions minutes and generate network traffic.

**Safe next step:** keep discovery manual or restricted to a dedicated opt-in label/dispatch until its seed scope and expected run cost are approved. Do not launch it from this audit.

### 6. Pullfrog is a manually dispatched agent workflow

- `.github/workflows/pullfrog.yml` is triggered by `workflow_dispatch` and invokes `pullfrog/pullfrog@v0`.

**Risk:** manual dispatch can consume model/agent quota. It is not needed for this audit.

**Safe next step:** leave it untouched and do not dispatch it.

## PR #375 status and scope

PR #375 is still an open draft and unmerged. Its current diff updates the four core workflows `ci.yml`, `playwright.yml`, `browser-quality-smoke.yml`, and `production-health-monitor.yml` to newer major action versions. That is a scoped action-runtime maintenance change, not a complete audit or migration of every workflow in `.github/workflows`. Other workflows continue to use older major action references and should be assessed individually rather than mass-upgraded without validation.

## Decisions intentionally not made

- No production workflow schedule changed.
- No workflow was disabled or deleted.
- No candidate import, live discovery, Project Oasis batch, email outreach, or Pullfrog agent was dispatched.
- No production Worker, D1, Pages deployment, secret, or application data was changed.
- No deployment hostname was used to evade the active Cloudflare interstitial.

## Recommended order

1. Confirm the single canonical public origin and the intended status of GitHub Pages.
2. Make the SEO and browser audit reports clearly distinguish Cloudflare Pages from the legacy GitHub Pages origin.
3. Review production health check coverage and incident history, then decide whether 15-minute cadence is justified.
4. Add a manual approval and strict cap to any production candidate import before future use.
5. Restrict multi-partition discovery to explicit opt-in dispatch.
6. Continue PR #375 as a separately validated core action-version update; do not mark it ready merely to force a merge.

## Status

- Audit: completed (read-only file inspection).
- Workflow changes: none.
- Production changes: none.
- Public homepage access: still blocked by the Cloudflare phishing interstitial; this audit does not change that status.


## Follow-up change prepared on the audit branch

After the main-branch snapshot above, a narrowly scoped follow-up was committed on `audit/workflow-cost-and-deploy-review-20261229`:

- `.github/workflows/marketing-audit.yml` now targets the canonical Cloudflare Pages hostname `https://pinkqueenplus-ads-preview.pages.dev/`, matching the canonical SEO audit target used by CI.
- The report filename and artifact name now explicitly identify Cloudflare Pages, preventing a legacy GitHub Pages report from being mistaken for canonical-site evidence.
- The offline SEO audit tests are configured to run with `if: always()`, and report upload uses `if: always()` with `if-no-files-found: warn`, so a blocked/failed network fetch does not suppress the diagnostic artifact or offline test result.
- The workflow uses the same Node 24-compatible action majors as the scoped maintenance work in PR #375 (`checkout@v7`, `setup-node@v7`, `upload-artifact@v7`).

**Validation boundary:** the edited workflow was read back from GitHub and the canonical URL, artifact label, and action references were verified in its contents. It has not yet been executed by GitHub Actions. No PR was opened because the repository's Pullfrog automation must not be triggered; the branch remains unmerged and production is unchanged. The Cloudflare canonical root is still known to return the phishing interstitial, so a future scheduled report may correctly show `audit_status: blocked`; that is a useful diagnostic, not a successful public-site access result.
