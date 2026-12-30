# Bounded publisher-discovery network boundary

Status: implementation proposal in a non-production branch. No scheduler, crawler job, D1 persistence, candidate import, or outbound discovery run is enabled by this change.

## Runtime boundary

The transport in `outreach/bounded-fetch.mjs` is intended only for a deployed Cloudflare Worker using the platform's global `fetch`. Do not wire it to an arbitrary Node fetcher or a user-supplied proxy in production.

Cloudflare documents outbound protections for Worker global `fetch()`: direct IP-literal requests are rejected; DNS names resolving to private, loopback, link-local, broadcast, or internal Cloudflare ranges are blocked. These platform controls are the runtime SSRF boundary; the module adds hostname, path, redirect, content-type, timeout, and byte-budget checks. They are not a claim that this application itself resolves and pins DNS answers.

Reference: https://developers.cloudflare.com/workers/runtime-apis/fetch/

## Redirect and DNS rules

- Every request uses `redirect: "manual"`; never use automatic redirect following for an untrusted publisher URL.
- Each redirect is resolved relative to the current URL and checked against the same-origin, exact-path allowlist, query-string prohibition, loop detection, and hop cap before another fetch.
- Each subsequent hop is a new Worker global `fetch()`, so Cloudflare's outbound IP protections apply again to its destination.
- Do not use `resolveOverride` as a general DNS-pinning workaround. Cloudflare documents that it only takes effect when both hostnames are within the same Cloudflare zone; arbitrary publisher domains do not satisfy that condition.
- A future runtime must not replace global `fetch` with a custom resolver/transport unless it can validate all A and AAAA answers, reject every non-public address, pin the validated address to the socket, preserve TLS SNI and the original Host header, and repeat the complete process on every redirect. If that transport cannot be demonstrated, keep discovery disabled.

Request reference: https://developers.cloudflare.com/workers/runtime-apis/request/

## Required caller contract

1. Fetch and parse `robots.txt` first. The caller must pass `robotsAllowed: true` only after a positive, current robots decision; unknown, failed, or disallowed policy must stop.
2. Enforce the returned per-host cooldown before the next request. The transport does not sleep or schedule work.
3. Use the deployed Cloudflare Worker global `fetch`, never an arbitrary proxy.
4. Persist only minimal evidence metadata after separate human-reviewed approval. Never store raw HTML, personal names, emails, or phone numbers in D1.
5. Keep the adapter disconnected from schedulers and production routes until a separate reviewed change authorizes staging-only activation.

## Implemented limits

- 8-second request timeout, including response streaming.
- 256 KiB maximum response and 5 MiB maximum tick bytes.
- 175 requests and 90 seconds maximum per tick, subject to caller-supplied counters.
- HTML/XHTML only; GET only; manual redirects; same-origin approved paths only.
- No cookies, authorization headers, form submissions, contact harvesting, persistence, scheduling, or outreach.

## Verification boundary

Unit tests use mocked fetch responses. They verify request construction, manual redirect handling, response limits, and fail-closed behavior. They do not prove Cloudflare DNS resolution behavior, live network safety, production deployment, robots compliance for any particular site, or a successful publisher discovery run.
