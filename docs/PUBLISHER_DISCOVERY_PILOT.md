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

The default run processes at most 25 unique valid domains, uses a strict 175-request budget, inspects only HTTPS same-origin pages, waits at least one second between requests, caps each HTML response at 512 KB, and checks robots.txt before probing homepage, /advertise, /advertising, /media-kit, /mediakit, and /about. Cross-origin redirects are refused. Non-HTML responses, timeouts, HTTP errors, oversized pages, and robots exclusions are recorded as blocked reasons.

## Output and interpretation

Each JSONL line is a domain observation with page URLs, timestamps, HTTP status, title/description, same-origin advertising-related links, and evidence signals. A signal is only a human-review candidate; it is not proof of an active ad product, available inventory, publisher consent, or a relationship with PinkQueenPlus Ads.

The tool does not collect email addresses, phone numbers, personal names, page bodies for storage, or user-generated personal information. It does not send messages, register users, create listings, or write to production.

## Test

```sh
node --test tests/probe-publisher-sites.test.mjs
```

## Next integration gate

Only after a human reviews pilot output should a separate PR propose a bounded Worker/D1 integration. That PR must include robots and per-host throttling, persisted evidence and counters, admin-only reporting, retry budgets, and migration review. No production migration or deployment is performed by this pilot.
