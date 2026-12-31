# Bounded publisher-site discovery pilot

This is a local, read-only research tool. It is intentionally not wired to the production Worker, D1, marketplace listings, contact tables, or email system.

## Run

Requires Node.js 22 or newer. Prepare a UTF-8 text file with one domain per line:

```text
example.com
publisher.example
```

Run:

```sh
node scripts/probe-publisher-sites.mjs domains.txt > observations.jsonl
```

## Safety and request limits

The default run processes at most 25 unique valid domains and uses a strict 175-request budget. It checks each site's `robots.txt` before probing the homepage and the following likely public information paths: `/advertise`, `/advertising`, `/media-kit`, `/mediakit`, `/about`, and `/contact`.

Only HTTPS pages are inspected. Redirects are limited to the same publisher origin; apex and `www` hosts are normalized for this check, while unrelated cross-origin redirects are refused. HTML responses are capped at 512 KB. The runner applies a minimum one-second request delay and honors a valid published `Crawl-delay` (bounded to 120 seconds) for the matching robots user-agent group. Non-HTML responses, timeouts, HTTP errors, oversized pages, and robots exclusions are recorded as blocked reasons.

## Output and interpretation

Each JSONL observation includes source page URLs and timestamps, HTTP status, title and description, a site identity, canonical URL where available, fixed-taxonomy sector hints, same-origin advertising-related links, and a short bounded evidence excerpt. Error/soft-404 pages are excluded from advertising evidence.

A signal is only a human-review candidate; it is not proof of an active ad product, available inventory, publisher consent, or a relationship with PinkQueenPlus Ads. A source URL, timestamp, and excerpt should be reviewed together before any prospect is considered further.

The tool does not collect email addresses, phone numbers, personal names, page bodies for storage, or user-generated personal information. It does not send messages, register users, create listings, or write to production. The current pilot writes its report to a local workflow artifact only; it does not persist observations to D1 or provide an admin dashboard.

## Test

```sh
node --test tests/probe-publisher-sites.test.mjs
```

## Remaining acceptance work

This local pilot does not yet complete the full publisher-discovery issue. Still outstanding are deterministic tests for redirect loops/maximum hops, timeout and oversized-response cancellation, plus robust live-network validation. The latest recorded live workflow is still running and has not produced an artifact, so it is not evidence of successful live discovery.

Canonical-URL deduplication is currently used for extracted page evidence, but persisted observations, bounded retry/failure persistence, durable per-host cooldown across runs, and an admin-only read-only report with persisted counters are not implemented.

Only after a human reviews a successful bounded pilot should a separate PR propose any Worker/D1 integration. That PR must include persisted evidence and counters, admin-only reporting, retry budgets, per-host throttling, and migration review. Production migration, deployment, scheduled crawling, outreach, and listing creation require separate review and explicit approval.

## AI-assisted discovery and pinned transport (2027-01-01)

The separate AI-assisted pipeline is implemented in `scripts/publisher_discovery_pipeline.py`; its network boundary is `scripts/safe_publisher_transport.py`. The pinned transport is HTTPS-only, rejects URL credentials and non-standard ports, resolves and validates public IP addresses, connects to the validated address while retaining TLS hostname verification, and revalidates every same-origin redirect. It fetches and evaluates `robots.txt` before page retrieval and enforces bounded response size, timeout, redirect count, and per-host delay. Cross-origin redirects and non-200 page responses fail closed; HTTP 206 partial content is rejected.

The pipeline uses local SQLite checkpoints and JSONL/CSV outputs. It does not write to production D1 or create marketplace listings. A candidate remains `prospect_needs_human_review`; neither a discovered domain nor an advertising-page signal is a verified publisher or confirmed available inventory.

### Measured live-pilot result

The earlier bounded Actions pilot attempted 8 domains, processed 0, and recorded 8 failures (including local Ollama timeouts and robots response/redirect failures). It produced no processed candidates, verified publishers, or approved inventory. No outreach or Production D1/Worker writes occurred. Future CI workflows run offline tests only; no live public-web crawl or Ollama pilot is launched by CI.

### Current-main integration

The discovery branch was integrated with the then-current `main` tree using a two-parent merge commit. For three paths changed on both sides, the newer `main` versions were retained: `.github/workflows/playwright.yml`, `matching/index.html`, and `tests/browser/account-ui.spec.mjs`. The branch-only discovery files were retained. Fresh CI on the resulting merge commit is required before the parent PR can be merged.

Operational acceptance still requires a real, separately approved local run on a supported machine with the required dependencies. That run must report exact domains attempted/processed, robots outcomes, pages fetched, errors, evidence-qualified candidates, and artifacts. It must not contact publishers or write to production.