# Publisher verifier: trust-boundary design (proposal)

Status: design-only; not deployed; no production data changes.

## Security objective

A publisher candidate must never become a verified publisher or advertising inventory merely because a browser/client submits fields such as `verified: true`, `independent: true`, `entityMatch: true`, a URL, or a copied excerpt.

The verifier is a future server-side component. Until it exists and is independently tested, every candidate remains `candidate_only`, and both publisher-review and inventory-approval eligibility remain false.

## Trust boundaries

1. **Untrusted client:** all submitted URLs, excerpts, timestamps, evidence classes, relationship claims, and booleans.
2. **Discovery/extraction:** may identify candidate pages and quote visible material; it cannot authenticate ownership or inventory.
3. **Verifier service:** server-controlled code only. It creates the challenge, retrieves the challenge response, applies bounded network policy, and records the raw response digest and observation metadata. It must not accept client-supplied verification outcomes.
4. **Independent operator evidence:** official registry/authority source or other pre-approved authoritative source. A second URL or a different hostname alone is not proof of independence.
5. **Human decision:** a human reviewer decides whether the evidence identifies the same legal operator and whether current advertising inventory is actually offered. Verification is not inventory approval.

## Domain-control challenge protocol (future implementation)

- Generate at least 256 bits of cryptographically random challenge material on the server.
- Bind the challenge to a normalized candidate hostname, a single purpose, an expiry, and a unique challenge ID.
- Accept either a DNS TXT response at a dedicated challenge name or an exact HTTPS well-known response at a fixed path. The verifier—not the browser—must perform the lookup/fetch and compare the exact challenge.
- Use a short expiry (for example, 15 minutes), one-time consumption, replay protection, and a bounded attempt rate.
- Do not accept a screenshot, pasted token, caller boolean, redirect, or content hosted on a different origin as proof.
- A successful challenge proves control of the hostname at that moment; it does not prove legal identity, editorial authority, or advertising inventory.

## Safe outbound request policy

- Permit only HTTPS for verifier fetches unless an explicit, reviewed exception exists.
- Reject URL credentials, IP-literal hosts, unsupported ports, malformed hostnames, and private/reserved destinations.
- Set `redirect: "error"` for challenge and authority fetches. Never follow an unvalidated redirect.
- Use strict request timeouts, small response-body limits, accepted content types, and bounded concurrency.
- Do not forward cookies, authorization headers, internal headers, or user-provided headers.
- Avoid logging challenge values, full query strings, personal data, or fetched page bodies.
- Cloudflare Workers blocks direct IP literals and private/internal DNS targets, but application-level URL validation and redirect rejection remain required. See Cloudflare Workers Fetch documentation.

## Independent operator corroboration

- Maintain an explicit allowlist/catalogue of official registries or authorities, with documented scope and source ownership.
- Verify that the authoritative record identifies the same legal operator and the relevant publisher/domain. Similar names are insufficient.
- A directory, search result, social profile, self-authored media kit, or second page on the same organization's sites is discovery context only.
- If no authoritative machine-verifiable source exists, return `human_review_required` only as a non-approving review task; never silently upgrade the candidate.

## Signed verifier result

If a later workflow needs to pass verifier results between services, issue a short-lived server-signed attestation containing at minimum:
- schema version and issuer;
- candidate ID and normalized hostname;
- challenge ID and verification method;
- evidence URL, source class, response digest, and observed-at time;
- operator entity identifier and the authority record reference;
- issued-at and expiry;
- unique token ID for replay prevention.

The signing key must be a Cloudflare Worker secret, never client-visible. Consumers must verify the signature, issuer, audience, expiry, candidate/hostname binding, and replay state. A signed result means the verifier performed its defined checks; it still does not equal human approval or confirmed advertising inventory.

### Offline domain challenge prototype

The branch also contains `outreach/publisher-domain-challenge.mjs`. It creates a 256-bit random nonce bound to candidate ID and normalized hostname, publishes DNS TXT and exact HTTPS well-known challenge instructions, applies a maximum 15-minute expiry, and requires an atomic one-time `store.consume` operation after a server-only proof resolver returns the exact hostname/method/value. Tests use an in-memory store and injected proof resolver only. This module does not perform DNS lookup, HTTP fetch, persistent storage, rate limiting, or legal-entity verification. A successful challenge would prove hostname control only, not legal identity, publisher status, or available ad inventory.

### Offline cryptographic prototype

The branch now contains `outreach/publisher-verifier-attestation.mjs`, an isolated HMAC-SHA-256 token primitive using Web Crypto, with strict issuer/audience/candidate/hostname/time binding and a required atomic `consumeJti` callback. The caller must supply server-verified claims; this module does not perform domain or registry verification. The signing key is supplied as a non-exportable `CryptoKey` and is not stored in source. This is an offline prototype only: no Worker secret, D1/KV replay store, endpoint, DNS operation, or production integration has been created. The dedicated tests are wired into Browser quality smoke CI.


### Staging-gated Worker route prototype

The branch now wires a moderator-session-protected `POST /api/admin/publisher-candidates/:id/domain-challenge` route. It is disabled unless `PUBLISHER_DOMAIN_CHALLENGE_TEST_MODE=enabled` and a separate `PUBLISHER_DOMAIN_CHALLENGE_DB` binding are supplied. The hostname is loaded from the candidate row in that dedicated database; the caller cannot choose or override it. The route creates a challenge only. It does not resolve DNS/HTTPS proofs, verify a domain, issue a verifier attestation, approve a publisher, or approve inventory.

A one-off isolated Cloudflare Worker integration run was subsequently completed against the dedicated staging D1. It loaded the same challenge route/service/adapter modules, used a temporary test-only bearer token (not the production moderator cookie/session flow), and exercised the route handler with a synthetic `fixture.invalid` candidate. Results: unauthenticated request rejected (401); authenticated test request created a challenge (201); candidate binding, hostname sourced from the candidate row, SHA-256 digest-only persistence, and 15-minute expiry checks all passed. The harness deleted the synthetic candidate and challenge in its `finally` cleanup. The temporary Worker and workers.dev subdomain were then deleted/disabled; staging fixture and challenge counts both returned to zero. This does not yet prove the full production Worker moderator-cookie middleware end-to-end; that remains a separate integration check.

The route unit tests pass in GitHub Actions, including disabled-mode, malformed-ID, unknown-candidate and digest-only persistence cases. The dedicated staging D1 currently has zero candidate rows, so an end-to-end HTTP request against a real candidate cannot be exercised without a separately authorized synthetic candidate fixture. No staging Worker binding/flag has been configured and no Worker has been deployed from this branch. Production remains untouched.

## Required tests before any integration

- forged client booleans and copied challenge strings are rejected;
- wrong hostname, wrong challenge, expired challenge, replay, and cross-candidate token are rejected;
- redirects, IP literals, private/reserved destinations, oversized bodies, slow responses, invalid content types, and malformed URLs fail closed;
- authority source mismatch, stale evidence, ambiguous legal-entity matches, and directory-only corroboration fail closed;
- signature tampering, wrong issuer/audience, expired token, and replayed token fail closed;
- no network or persistence is used in unit tests; integration tests use controlled fixtures;
- no candidate can become inventory without a separate, explicit human inventory review.

## Explicit non-goals

This proposal does not authorize production implementation, D1 writes, secrets creation, DNS changes, outbound crawling, email/outreach, reviewer grants, merging, or deployment. Those steps require separate review and authorization. Free-tier constraints apply; no paid verification service is assumed.


### Prepared D1 challenge persistence adapter

The challenge module now hashes the random nonce with SHA-256 before passing it to storage. The injectable D1 adapter in `outreach/publisher-domain-challenge-d1.mjs` stores only the digest, retrieves the binding metadata, and consumes a challenge through one conditional `DELETE ... RETURNING` statement that checks the digest and expiry atomically. The prepared schema is `migrations/20261231_publisher_domain_challenges.sql`. Adapter tests use a fake D1 binding and assert SQL shape/parameters only; they do not connect to a database. The migration is not applied, no D1 binding is configured, and no production endpoint uses this adapter. Persistent-store availability, concurrency behavior on Cloudflare D1, retention/cleanup, rate limiting, and real DNS/HTTPS proof resolution remain unverified.

### Offline official registry evidence verifier prototype

The branch adds `outreach/publisher-registry-evidence-verifier.mjs`. It is a server-side fetch boundary that requires a trusted, server-configured registry source descriptor and a source-specific parser. It restricts HTTPS requests to the configured origin and path prefix, rejects redirects, limits response size and time, requires JSON, and checks the exact registration identifier and normalized legal name, active status, a record update within 90 days, and an official-record domain link. A positive result is only `official_record_match_pending_human_review`; inventory approval is always false.

The verifier is deliberately not connected to publisher discovery, the candidate-review bridge, a Worker route, D1, KV, or any live registry source. The repository currently has no production-ready allowlisted registry catalogue or source-specific parser. The source descriptor and parser must be selected by trusted server configuration and must never be accepted from a browser/client. A generic adapter test fixture does not prove that any real country's registry exposes all required fields, especially a publisher-domain relationship. If an official registry does not publish a domain-to-entity relationship, the verifier must fail closed rather than infer it from a directory, media kit, or self-assertion.

The new test file covers allowlist boundaries, redirect rejection, status/content type, response size, stale/future records, entity mismatch, domain mismatch, and the no-inventory-approval invariant. Tests have been authored but have not yet been executed in GitHub Actions; doing so through the existing PR workflows would also trigger unrelated staging and production smoke jobs. No real registry was queried, no crawl was performed, and no data was written.
