# Publisher observations HTTP test gate

Date: 2026-12-29

## Current verified state

- The publisher-observations route exists on research branch `research/publisher-probe-safety-tests-20261229`.
- Node tests import the actual `worker.js` module and invoke its `fetch(request, env, ctx)` handler. The test suite covers admin authentication, bounded query parameters, SELECT-only observation retrieval, shared rate-limit accounting, safe error responses, and security headers.
- GitHub Actions run #21: 19 tests passed, 0 failed.
- GitHub Actions run #22: workflow completed successfully after the focused workflow was updated to include the admin-boundary tests.
- The draft observation schema and its constraints were applied and validated only in the isolated D1 test database `pinkqueenplus-ads-test-20261224` (`b3236a96-bbf2-4917-ac53-ad26fe2609fd`). The table is empty after cleanup.

## Why a live HTTP request is currently blocked

A read-only Cloudflare architecture inspection on 2026-12-29 showed:

- Worker: `pinkqueenplus-ads-api`.
- Deployed version: `fd0b7055-d110-478a-a57b-763ff4eb3675` (100% traffic).
- Worker preview deployments: disabled.
- The deployed Worker's `DB` binding points to production D1 `pinkqueenplus-ads-db` (`7841b300-3ecd-4454-b44c-906ef7677e5e`).
- The research-branch route is not part of that deployed version.

Therefore, calling the deployed admin endpoint—even with a missing or invalid admin key—would execute the shared admin rate-limit accounting against production D1 before returning 403. That would be a production write and is not an acceptable test under the project's no-production-write constraint.

## Safe release gate

Do not call the production endpoint and do not deploy this branch merely to obtain an HTTP test. A live HTTP test can proceed only after an explicitly isolated Worker test target is available, with:
1. the research-branch code,
2. a binding exclusively to test D1 `b3236a96-bbf2-4917-ac53-ad26fe2609fd`,
3. no production secrets, queues, schedules, or production resource bindings,
4. an explicit test hostname/preview URL, and
5. a teardown plan.

Until then, the current status is **blocked for live Cloudflare HTTP verification** and **passed for local Worker-handler integration tests**.

No production Worker deployment, production D1 migration or writes, listings, accounts, messages, or outreach were performed for this work.


## Isolated test target provisioned

- New clean EU D1 database: `pinkqueenplus-obs-http-test-20261229` (`48c621f8-7d43-48d9-b14a-555d52f8adac`). It contains only `pp_admin_config`, `pp_rate_limits`, and `pp_publisher_source_observations` plus the two observation indexes. No production data was copied.
- New Worker: `pinkqueenplus-obs-http-test-20261229`; deployed version `2f6df614-7c63-462a-ab5b-298195f8a7f0`; deployment `d13c8585-4749-4764-bd1a-7ab35443ba70`.
- Its only resource binding is `DB` to the clean test D1 above. It has no production D1, Vectorize, AI, Gmail bridge, queue, or cron binding. workers.dev is enabled for this isolated test Worker; preview URLs are disabled.
- Test URL: `https://pinkqueenplus-obs-http-test-20261229.mo-zandi1364.workers.dev/api/admin/publisher-observations`.
- A unique admin-key hash is installed only in this test D1; the plaintext key is not stored in the repository or shown in this report.

## HTTP verification status

The focused GitHub Actions workflow now includes a real HTTP smoke step that requests the test URL without credentials and expects the actual Worker to return 403 plus the three security headers. This deliberately exercises only the unauthenticated guard; the successful authenticated query path remains covered by the Worker-module integration tests and SQL validation. The new workflow commit is `d36c0a188d5523a9862a6e98d106229982e5c647`; its Actions run has not yet been observed, so do not mark the HTTP smoke as passed until a successful run and its logs are available.

No production Worker, production D1, Pages deployment, account, listing, message, or outreach was changed.


## Isolated Worker HTTP gate — 2026-12-29

Verified from GitHub Actions run #23:
- Run: https://github.com/mozandi1364-debug/pinkqueenplus-ads/actions/runs/52410645486
- Commit: `d36c0a188d5523a9862a6e98d106229982e5c647`
- Job `test`: completed successfully.
- The step `Verify isolated Cloudflare Worker admin guard over HTTP` completed successfully.
- The workflow's explicit assertions require HTTP 403 for an unauthenticated request, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and JSON body `{"error":"Forbidden."}`.

Cloudflare architecture was independently re-read for `pinkqueenplus-obs-http-test-20261229`: deployment is active; only the isolated D1 binding `DB` is present; workers.dev is enabled; previews, schedules, routes and custom domains are absent. This is a separate Worker and separate test database, not the production Worker/database.

Scope: this verifies the unauthenticated HTTP boundary and security headers only. It does NOT prove successful authenticated admin retrieval, production deployment, or production readiness. No production Worker, production D1, Pages deployment, user records, listings, or outreach were changed.


## Authenticated live HTTP gate — 2026-12-29

Follow-up inspection of the isolated D1 database confirmed the required `pp_admin_config` and `pp_rate_limits` tables exist, with one admin-config row and one rate-limit row; the publisher-observations table remains empty. No key material or hash was exposed in this report.

The repository unit tests already exercise both successful admin-key authorization (HTTP 200 with bounded observation results) and missing/wrong-key rejection (HTTP 403), using a mocked D1 binding. The live Actions run #23 only performs the unauthenticated HTTP check; it does not perform an authenticated request.

The authenticated live HTTP test is **blocked / not run**: the available free Cloudflare API tool can query D1 but cannot issue an arbitrary outbound HTTP request with a custom `X-Admin-Key` header; the available interactive browser automation is metered, which conflicts with the zero-cost requirement. No paid automation was used, no new admin credential was generated or exposed, and no D1 writes were made. To complete this gate without cost, the repository owner can run a one-time curl request from a trusted local shell with the test-only admin key, or provide a secure CI secret and an approved workflow path. Do not reuse the production admin key.

This does not change the previous successful unauthenticated HTTP gate. Production remains untouched.
