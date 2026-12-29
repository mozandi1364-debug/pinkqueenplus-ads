# GitHub Actions Deployment and Permissions Follow-up — 2026-12-29

## Scope

Read-only follow-up against the audit branch `audit/workflow-cost-and-deploy-review-20261229`. The branch was compared with `main` and the relevant workflow files were fetched directly from GitHub. No workflow was dispatched, no production resource was modified, and no deployment was triggered.

## Verified branch state

- The audit branch is 3 commits ahead of `main`, 0 behind.
- Its only workflow-file diff against `main` is `.github/workflows/marketing-audit.yml`; the audit report is the only other changed file.
- The marketing audit follow-up now targets the canonical Cloudflare Pages hostname, labels its artifact as Cloudflare Pages, and preserves offline tests and artifact upload with `if: always()`.
- This workflow content was read back from GitHub. It has not been executed by GitHub Actions, so no successful run is claimed.

## Additional findings

### 1. Production health monitor still has older action references on this branch

The branch copy of `.github/workflows/production-health-monitor.yml` still uses:

- `actions/checkout@v4`
- `actions/setup-node@v4`
- `actions/github-script@v7`

This is separate from PR #375, which is an unmerged draft and therefore does not change `main` or this audit branch. Do not assume the Node 24 action maintenance is deployed or globally applied. Any later update must be validated workflow-by-workflow.

### 2. Issue-write permission is granted at workflow scope

The production health monitor declares:

```yaml
permissions:
  contents: read
  issues: write
```

The monitor needs issue-write access only for its incident create/comment/close steps. The current workflow-level grant makes that permission available to every job step. Recommended hardening: retain read-only permissions by default and grant `issues: write` only at the smallest job/step boundary that performs incident handling, after confirming GitHub Actions permission semantics and testing the resulting workflow. This report does not change the permission.

### 3. Monitoring cadence has a measurable upper bound, but no safe reduction is approved yet

The production monitor schedule remains every 15 minutes (up to 96 scheduled runs/day), in addition to push and manual runs. The job timeout is 4 minutes. This is a material Actions-minute and endpoint-traffic cost. However, the current evidence does not establish that a slower cadence would preserve the desired incident detection time. Keep the schedule unchanged until recent run history, false-positive rate, and the required detection objective are reviewed.

### 4. Canonical and legacy checks must remain separately labelled

The existing audit records two origins: canonical Cloudflare Pages and legacy GitHub Pages. The marketing-audit branch change resolves the scheduled SEO workflow's target inconsistency, but the CI/browser workflows still contain legacy-host checks. A pass against the legacy host must never be reported as proof that the canonical Cloudflare hostname is reachable. Do not remove legacy checks until the Pages deployment configuration and rollback/retirement decision are independently verified.

### 5. Deployment mechanism is not yet fully established by this inspection

Repository code search for `cloudflare/pages-action`, `wrangler pages deploy`, and related deploy phrases did not identify a definitive GitHub Actions Pages deploy workflow. This negative search result is not proof that no deployment mechanism exists: Cloudflare's GitHub integration may deploy directly from the connected repository. The confirmed production deployment history is managed through Cloudflare Pages, and this follow-up did not alter it. Before changing deployment triggers, inspect Cloudflare Pages Git integration and build settings directly.

## Next safe actions

1. Inspect Cloudflare Pages Git integration/build configuration to establish whether production deploys are triggered natively by pushes to `main` or by a repository workflow.
2. Review recent production monitor run history and incident quality before changing its 15-minute cadence.
3. Prepare a least-privilege permission change on a separate branch only after validating the exact workflow behavior.
4. Keep PR #375 draft/unmerged unless it can be safely validated without triggering Pullfrog.
5. Keep all canonical-host checks explicit; the known Cloudflare phishing interstitial remains a separate external blocker.

## Status

- Read-only workflow and branch inspection: completed.
- Additional findings documented: completed after commit/read-back.
- Production changes or deployment: none.
- Workflow execution from this branch: not performed.
- Canonical homepage access: still blocked by the previously confirmed Cloudflare phishing interstitial.


## Cloudflare Pages source-of-truth confirmation

A direct read-only GET of the Cloudflare Pages project configuration confirmed:

- Pages project: `pinkqueenplus-ads-preview` (project ID `87979bc4-a548-40a6-b10b-894deb60665c`).
- Git source: `mozandi1364-debug/pinkqueenplus-ads`.
- Production branch: `main`.
- Git deployments and production deployments are enabled.
- Preview deployments are enabled for all branches (`preview_deployment_setting: all`, include pattern `*`).
- Build command: `node scripts/build-pages.mjs`; output directory: `dist`.

The API also showed a preview deployment automatically queued by the push of this documentation-only audit branch (commit `a275a9f9aed145cefd7d439b39cf79fbec516905`); at the time of inspection its build stage was active and deploy stage idle. This is a branch preview, not production. The latest canonical production deployment remained associated with `main` commit `79343f3d000572b856b2e36ceaa487cee5f4dd04`, with build and deploy stages successful.

**Conclusion:** Cloudflare's native Git integration is the confirmed Pages deployment path. No separate GitHub Actions Pages deploy workflow is required based on current evidence. Keep production deployment tied to `main`; treat all branch previews as non-production. Because the project allows previews from every branch and its preview configuration may share application bindings unless isolated, do not use preview environments for real user data or authenticated production operations.
