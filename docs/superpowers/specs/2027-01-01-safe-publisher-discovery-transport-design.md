# Safe Publisher Discovery Transport — Design

**Date:** 2027-01-01  
**Status:** Proposed; implementation not authorized until owner review  
**Related work:** PR #403 robots policy evaluator; PR #294 local-first discovery engine

## Intent

Connect the existing pure, fail-closed `robots.txt` evaluator to a controlled publisher-source retrieval workflow without turning it into an unrestricted crawler. The goal is to gather evidence from public advertising/media-kit pages while respecting publisher policy and keeping candidate leads separate from verified inventory.

## Goals

- Retrieve only operator-supplied, public HTTPS publisher URLs in a bounded local research run.
- Retrieve and evaluate the site's `robots.txt` before any target page request.
- Enforce same-origin redirects, byte limits, redirect limits, per-host cooldowns, timeouts, and private/internal network blocking.
- Store research output locally with source URL, timestamp, exact evidence excerpt, and a review status.
- Fail closed on DNS, policy, parsing, network, redirect, size, or timeout ambiguity.
- Keep the transport disconnected from Worker production routes and D1 writes.

## Non-goals and anti-goals

- No autonomous or scheduled internet crawling.
- No arbitrary URL input from public users.
- No bulk collection of personal contact details.
- No email, DM, form submission, or other outreach.
- No automatic publisher approval, listing publication, or inventory verification.
- No production or staging D1 writes.
- No paid services, hosted inference credits, or new recurring infrastructure.
- No bypassing robots policy, access controls, rate limits, or publisher restrictions.

## Constraints

- Existing `outreach/robots-policy.mjs` remains a pure evaluator; it performs no network requests.
- Existing tests in `tests/robots-policy.test.mjs` remain the policy contract.
- Existing local-first discovery work (PR #294) is the preferred integration point; do not create a second crawler stack.
- Candidate/Needs Review/Verified Source/Approved Listing remain distinct states.
- Public advertising pages are evidence of a possible opportunity, not proof of owner consent or current available inventory.
- No deployment, merge, D1 schema/data change, or outreach is part of this work.

## Approaches considered

1. **Activate a Worker-side generic fetcher.** Rejected: a generic Worker fetcher introduces SSRF and DNS-rebinding risks, and safely pinning/validating resolved addresses is not guaranteed by URL parsing alone. It would also move crawling into production infrastructure.
2. **Add a hosted browser/agent service.** Rejected: introduces provider dependence, potential credit use, and a broader external data path contrary to the zero-cost constraint.
3. **Integrate the evaluator into the existing local-first, operator-run discovery pipeline.** Recommended: it reuses the existing local research path, keeps network activity explicit and bounded, and leaves production systems untouched.

## Proposed design

The local CLI accepts a finite operator-supplied domain list and processes one host at a time. Before fetching a target page it:

1. Normalizes the hostname and requires HTTPS.
2. Resolves DNS and rejects loopback, private, link-local, multicast, reserved, and otherwise non-public addresses; if the transport cannot enforce the resolved destination against rebinding, it must refuse the request rather than claim SSRF protection.
3. Fetches only `https://<host>/robots.txt` with redirects disabled, a strict timeout, and a streaming 64 KiB cap.
4. Validates status, MIME type, redirect count, origin, and response size, then calls `robotsFetchGate` for the exact target path.
5. Fetches only same-origin paths explicitly supplied in the operator's input, using manual redirect handling and revalidating every redirect destination.
6. Enforces a minimum one-hour per-host cooldown or the larger parsed crawl-delay, a small per-host page cap, and a total run budget.
7. Writes local JSONL only. Every record includes source URL, fetch timestamp, policy decision, evidence excerpt, and status `candidate` or `needs_review`.

If safe destination pinning is unavailable in the selected runtime, the implementation must stop at the policy-check stage and document that limitation; it must not silently downgrade to URL-only checks.

## Acceptance criteria

- Tests prove no target-page request occurs when robots retrieval fails, is missing, oversized, malformed, cross-origin redirected, or disallows the path.
- Tests prove redirect chains are bounded and every redirect is revalidated.
- Tests prove non-public IP ranges and DNS resolution ambiguity are rejected.
- Tests prove per-host cooldown and total page/run caps.
- Tests prove no D1, Worker, scheduler, or outreach integration exists.
- An offline fixture run demonstrates local JSONL output and evidence labeling.
- A real-network pilot is a separate owner-approved action and is not part of this design or its implementation PR.

## Review boundary

The owner must approve this design before implementation. A reviewer should specifically challenge DNS rebinding protection, redirect handling, robots group semantics, rate limiting, and the candidate-versus-approved distinction.
