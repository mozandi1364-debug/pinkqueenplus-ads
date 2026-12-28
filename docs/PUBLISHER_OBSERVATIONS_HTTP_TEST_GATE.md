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
