# Safe Publisher Discovery Transport Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Safely connect the existing robots policy evaluator to the local-first publisher research workflow without enabling production crawling or writes.

**Architecture:** Reuse the existing local-first discovery pipeline and its operator-supplied finite URL corpus. Keep policy evaluation pure; add a transport boundary that fails closed if public-address enforcement and redirect validation cannot be guaranteed.

**Tech Stack:** Existing Node.js 22+ modules, existing local-first discovery tooling, node:test, local JSONL artifacts.

**Spec:** `docs/superpowers/specs/2027-01-01-safe-publisher-discovery-transport-design.md`

## Global Constraints

- No paid services, hosted inference credits, or new recurring infrastructure.
- No Worker or Pages production integration.
- No D1 reads/writes as part of transport execution; no migrations.
- No autonomous scheduling, public-user URL fetching, or unrestricted crawling.
- No email, DM, forms, or other outreach.
- No automatic publisher approval or listing publication.
- Fail closed when public destination pinning cannot be guaranteed.

## Review Focus

- DNS rebinding between validation and connection: transport must refuse if destination pinning is unavailable; test the refusal path.
- Redirect to another origin or non-public address: reject before following; test each hop.
- Missing, invalid, oversized, or unavailable robots.txt: no target-page request; test all cases.
- Per-host cooldown and run/page limits: enforce without sleeping unboundedly; test boundary values.
- Candidate evidence mistaken for approved inventory: output must preserve candidate/needs-review labels; test serialized output.

---

### Task 1: Map and lock the existing local-first integration boundary

**Files:**
- Read: `outreach/robots-policy.mjs`
- Read: `tests/robots-policy.test.mjs`
- Read: existing local-first discovery files from PR #294
- Modify only after owner approval: focused adapter module and tests

**Interfaces:**
- Consumes: `robotsFetchGate({ status, contentType, body, bytes, redirected, sameOrigin, redirectCount, userAgent, path })`
- Produces: a local-only transport adapter; no production route or D1 interface.

- [ ] Confirm the current local-first CLI entry point and its fetch abstraction from source, not assumptions.
- [ ] Record the exact integration seam and avoid creating a parallel crawler.
- [ ] Verify current policy tests are included in CI; do not rerun unrelated successful suites absent a change.

### Task 2: Define safe destination validation

**Files:**
- Create: focused destination-validation module only if the existing local pipeline has no equivalent
- Test: focused destination-validation tests

**Interfaces:**
- Input: HTTPS URL plus resolved address set.
- Output: allow only when every resolved destination is public and the transport can enforce the validated destination at connection time; otherwise return a stable deny reason.

- [ ] Write tests for loopback, RFC1918, link-local, multicast, reserved, IPv4-mapped IPv6, mixed public/private answers, malformed hosts, and DNS failure.
- [ ] Run the focused tests and confirm they fail for the missing validator.
- [ ] Implement the minimum validator and connection-pinning contract.
- [ ] If the chosen runtime cannot pin the validated address, implement an explicit fail-closed refusal instead of URL-only validation.
- [ ] Run focused tests.

### Task 3: Add robots-first bounded transport

**Files:**
- Create or modify: one local transport adapter at the integration seam established in Task 1
- Test: transport adapter tests

**Interfaces:**
- Input: finite operator-supplied same-origin target URLs and explicit run limits.
- Output: local page content plus a policy/evidence record; no remote side effects.

- [ ] Test that robots.txt is fetched before any target page.
- [ ] Test timeout, streaming byte cap, MIME, HTTP status, manual redirects, and per-hop same-origin/public-address validation.
- [ ] Test that policy denial or any ambiguity prevents target-page retrieval.
- [ ] Implement one-host-at-a-time processing, per-host cooldown, page cap, and total run budget.
- [ ] Run focused transport tests.

### Task 4: Preserve evidence and status boundaries

**Files:**
- Modify: existing local JSONL writer only if needed
- Test: local artifact serialization tests

- [ ] Test that each record includes source URL, timestamp, robots decision, exact evidence excerpt, and candidate/needs-review status.
- [ ] Test that no output field labels a prospect as an approved listing or verified inventory.
- [ ] Implement only the minimal serialization changes.
- [ ] Run artifact tests.

### Task 5: Offline verification and review

- [ ] Run the focused test files.
- [ ] Run the complete repository test command and report all failures, including unrelated ones.
- [ ] Run an offline fixture-only pilot; do not contact the network.
- [ ] Inspect the diff for Worker/D1/deploy/outreach paths and reject any such coupling.
- [ ] Update the PR with exact commits, tests, limitations, and evidence.
- [ ] Keep the PR Draft and unmerged pending owner review and separate approval for any real-network pilot.

## Self-review

- Scope is limited to local-first transport integration; no new hosted or production subsystem is proposed.
- Every security boundary has a corresponding test requirement.
- DNS rebinding is explicitly treated as a hard blocker unless connection-time pinning is available.
- No live crawling or data mutation is included in this plan.
