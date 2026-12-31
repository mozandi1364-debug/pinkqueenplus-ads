# Free Preview Hostname Restriction Implementation Plan

> **For agentic workers:** Execute this plan task-by-task using the approved isolated branch. Steps use checkbox syntax for tracking.

**Goal:** Deny public requests to the Preview Pages project hostname and its subdomains while preserving Production access.

**Architecture:** The existing `scripts/build-pages.mjs` emits the advanced Pages Worker. Add a small, pure hostname predicate and embed it in the generated Worker before any API or asset routing. An integration test builds the Worker and exercises the generated handler with fake static assets.

**Tech Stack:** Node.js 22 built-in test runner; Cloudflare Pages advanced Worker; existing build script.

**Spec:** `docs/superpowers/specs/2027-01-01-preview-hostname-restriction-design.md`

## Global Constraints

- Restrict only `pinkqueenplus-ads-preview.pages.dev` and hostnames ending in `.pinkqueenplus-ads-preview.pages.dev`.
- Production hostname `pinkqueenplus-ads-global.pages.dev` must not be blocked.
- Run the restriction before API, sitemap, listing, and static asset handling.
- The denied response is HTTP 403, plain text, `Cache-Control: no-store`, and `X-Robots-Tag: noindex, nofollow`.
- No Access enrollment, paid services, production writes, settings changes, merge, or Production deployment.

## Review Focus

- Lookalike hostnames that merely contain the Preview name must remain accessible.
- A hostname with uppercase letters or a trailing DNS dot must still be recognized as the Preview host.
- Preview subdomains must be blocked, not only the project root.
- The production hostname and unrelated Pages hostnames must remain unaffected.
- Blocked requests must not invoke the asset handler or API proxy.

---

### Task 1: Add generated-Worker regression tests

**Files:**
- Create: `tests/pages-preview-host-guard.test.mjs`
- Modify: `.github/workflows/ci.yml`

**Interfaces:**
- Consumes: `scripts/build-pages.mjs` build contract and generated `_worker.js`.
- Produces: executable integration coverage for Preview/Production host behavior.

- [ ] **Step 1: Write the failing integration test.** Build the Pages Worker into a temporary directory using `PAGES_OUTPUT_DIR`; dynamically import the generated `_worker.js`; assert 403/no-store/noindex for Preview root and subdomains; assert asset pass-through for Production, unrelated hosts, and lookalikes; assert denied requests do not call `ASSETS.fetch`.
- [ ] **Step 2: Run the test against current main-derived branch.** Run `node --test tests/pages-preview-host-guard.test.mjs`. Expected: Preview-host assertions fail because the generated Worker currently serves the asset.
- [ ] **Step 3: Add the new test to the named Node 22 CI test command.** Keep the existing CI tests intact.
- [ ] **Step 4: Commit the failing regression test and CI wiring.**

### Task 2: Implement the hostname guard

**Files:**
- Create: `scripts/preview-host-guard.mjs`
- Modify: `scripts/build-pages.mjs`
- Test: `tests/pages-preview-host-guard.test.mjs`

**Interfaces:**
- Consumes: generated Worker integration test from Task 1.
- Produces: `isRestrictedPreviewHostname(hostname: string): boolean` and an embeddable source string for the generated Worker.

- [ ] **Step 1: Add a pure helper test** for exact root, subdomain, uppercase/trailing-dot host, production, unrelated host, and lookalike.
- [ ] **Step 2: Run the focused test and verify it fails** because the helper module does not yet exist.
- [ ] **Step 3: Implement the pure hostname predicate** with case normalization, optional trailing-dot normalization, exact root matching, and dot-delimited subdomain matching.
- [ ] **Step 4: Embed the same predicate in the generated Worker** and return the specified 403 response immediately after parsing the request URL and before all routing.
- [ ] **Step 5: Run the focused integration test and full relevant CI test command.** Expected: all host cases pass; Production and unrelated hosts still reach the fake asset handler.
- [ ] **Step 6: Run `npm run build:pages` and verify generated `_worker.js` contains the guard.**
- [ ] **Step 7: Commit implementation and tests.**

### Task 3: Preview-only validation and Draft PR

**Files:**
- Modify: PR description only, if needed.

- [ ] **Step 1: Wait for all PR checks and inspect exact commit/check results.**
- [ ] **Step 2: Confirm the Cloudflare Pages deployment is explicitly `environment=preview` and belongs to `pinkqueenplus-ads-preview`. Stop if any check indicates Production.**
- [ ] **Step 3: Read-only validate Preview hostname returns 403 and Production homepage plus `/api/health` remain operational.**
- [ ] **Step 4: Keep the PR Draft and unmerged; report evidence and any remaining limitations.**

## Execution Notes

- Use branch `security/restrict-preview-hostname`, based on main commit `c2695145a8e7fbb6ca56c6b114e6fd883176fb3f`.
- PR base is `main`; do not merge it.
- Branch `3d-hero-reference` and PR #3 remain untouched.


## Deployment record

- Cloudflare Pages project `pinkqueenplus-ads-preview` production branch is temporarily pinned to `security/restrict-preview-hostname` for the approved guarded deployment. Keep the guard in this branch; do not reset the production branch to `main` without a separate security review because that would reopen the public root hostname.
