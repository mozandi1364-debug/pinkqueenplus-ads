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
