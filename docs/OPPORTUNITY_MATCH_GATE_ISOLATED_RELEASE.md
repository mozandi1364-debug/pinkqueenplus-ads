# Isolated Publisher Opportunity → Matching Gate

**Date:** 2026-12-30  
**Status:** isolated implementation and regression tests; not merged or deployed.

## Purpose

This adapter is the narrow boundary between a structured publisher opportunity and the existing deterministic matching engine. It does not publish listings or contact publishers/advertisers.

## Fail-closed requirements

A candidate is withheld unless all existing opportunity eligibility checks pass, ownership/authority evidence is present with a dated human review, moderation has a valid ISO review timestamp, and publisher-confirmed availability has a dated confirmation followed by a later unexpired expiry. Ownership and metrics evidence URLs must use HTTPS and cannot embed credentials. A reach value is treated as verified only when its verification label is accompanied by a dated verification timestamp and HTTPS evidence URL; otherwise it is excluded from reach scoring. Advertiser criteria are validated first and every explicitly selected category, country, language, any one of the publisher-declared formats, and verified-reach floor remains a hard constraint. The selected format is carried into the explainable match factors. Eligible previews also return matched/unmatched factor details and an explicit caveat that the weighted rule score is not a probability or performance guarantee. Publisher-reported, unverified reach is clearly labelled and is not used to satisfy a minimum-reach requirement.

Publisher-reported reach is never converted to verified reach. If metrics are not verified, the matcher receives a numeric reach of zero and a provenance label of `publisher_reported_not_verified`; it cannot satisfy a minimum reach constraint.

## Current publisher-draft contract

The current `buildStructuredOpportunity()` output is deliberately a draft: `status=draft`, availability is `not_confirmed`, and ownership review is `pending_human_review`. It does not contain a moderation approval, dated ownership review, or dated availability confirmation. The adapter therefore rejects this real builder output with `review_required`. A separate trusted human-review workflow and a deliberate API-to-adapter mapping are still required before any approved record can become a candidate. Do not populate approval timestamps or verification labels from publisher-submitted fields.

The integration regression test constructs an opportunity using the actual publisher builder and asserts that it remains ineligible. This verifies the safety boundary, not a production data connection.

## Human-review envelope boundary

A separate `pinkqueenplus.publisher-human-review/1.0` schema and validator now define the minimum review record: opaque opportunity ID and source version, explicit ownership/moderation decisions, reviewer reference, review timestamp, separately recorded publisher availability confirmation and expiry, and advertiser-contact authorization. The validator rejects stale source versions, future/malformed dates, unapproved decisions, unexpected fields and missing moderator-authenticated server context.

This is a validation contract, not authentication or a cryptographic signature. The `trustedContext` argument must be constructed exclusively from the server's authenticated moderator session; never accept it from request JSON, browser state, or publisher input. The publisher availability confirmation must likewise originate from a separately authenticated owner action. No production endpoint currently creates these envelopes, and no record is mapped into a live matching feed. The CI fixtures are synthetic.

## Server-injected submission boundary

`publisher-review-submission.mjs` provides a dependency-injected service boundary for a future Worker route. It does not read a moderator role, reviewer reference, or publisher confirmation from request JSON. The Worker must inject:
- a moderator authenticator backed by a server-side authorization mechanism and returning an accountable, stable reviewer reference;

Important integration finding: the current main-branch `hiveAdminAuthorized()` helper validates a shared `X-Admin-Key` against `pp_admin_config` and returns only a boolean. It does not identify an individual reviewer. Do not invent a reviewer identity or use a client-supplied reference. A named moderator session/identity or an explicitly labelled shared-operator audit identity is required before this submission service can be wired to production.
- a current opportunity loader that reads the authoritative source version;
- an owner-confirmation verifier that proves the authenticated publisher owns the current opportunity and has confirmed availability;
- a persistence callback that writes only after all checks pass and records an audit event atomically with the review.

The service overwrites browser-supplied reviewer identity and availability timestamps with values returned by trusted callbacks. It rejects missing moderator authorization, missing owner confirmation, stale source versions, or failed review decisions before invoking persistence. Tests use mock callbacks and in-memory captures only. No Worker route, D1 table, production write, or deployed moderator workflow has been added. Integration must not use the ordinary publisher/advertiser role as a moderator role; it must use the existing server-side admin authorization mechanism.

## Named moderator session boundary

A separate `named-moderator-session-auth.mjs` adapter now resolves an individual moderator from a server-side session store. It accepts only the `__Host-pp_admin_session` cookie; it does not accept a bearer token, reviewer ID, role, or MFA claim from request JSON. The injected resolver must validate the opaque session against server-owned storage and return the associated user record. The adapter rejects missing, malformed, revoked, inactive, expired, wrong-role, future-MFA and stale-MFA sessions. MFA freshness is bounded to 12 hours by default.

The cookie policy is `Secure; HttpOnly; SameSite=Strict; Path=/`, with no Domain attribute and an eight-hour browser max-age. The server-side session store remains authoritative: it must enforce idle and absolute expiry, revoke sessions on logout, and preferably store a one-way token verifier rather than reusable raw session tokens. The review POST route must additionally enforce same-origin/CSRF protections and rate limits; SameSite is defense in depth, not the only CSRF control.

The cookie parser also rejects duplicate occurrences of the moderator session-cookie name before consulting the session store; it never chooses one ambiguous value. A regression test verifies that duplicate cookies cause zero session-store lookups. 

## Isolated D1 session-store contract

The migration draft `migrations/20261230_moderator_sessions.sql` creates two additive tables: `pp_moderator_access` for explicit, revocable moderator grants and `pp_moderator_sessions` for hashed session verifiers and server timestamps. The D1 adapter in `moderator-session-d1-store.mjs`:
- creates a session only when the moderator grant is active, the user account is active and email-verified, TOTP MFA is enrolled, and the server-verified MFA timestamp is no more than 12 hours old; it derives creation and expiry timestamps from the server clock and caps the session at eight hours;
- stores only the SHA-256 token hash, never the raw browser token;
- resolves the hash through the session, user, moderator-grant and currently enrolled MFA tables, failing closed if any access or MFA enrollment is inactive or revoked;
- revokes an individual session using a server timestamp and idempotent update.

The adapter uses a D1-compatible `prepare/bind/first/run` contract and is covered by mock-based tests. The migration itself is also executed by `scripts/test_moderator_session_migration.py` against an in-memory SQLite database in CI, checking foreign keys, lowercase hexadecimal hash constraints, timestamp chronology, revocation, and empty-by-default behavior. The migration is also validated in a separate Cloudflare D1 test database, `pinkqueenplus-moderator-auth-test-20261230`, created in the EU jurisdiction with read replication disabled.

### D1 verification boundary (2026-12-30)

The remote Cloudflare test database schema and indexes were read back from `sqlite_master`. The exact session-resolution SELECT used by `createD1ModeratorSessionStore().resolve()` was executed against that remote test database and returned zero rows for a non-existent synthetic hash, as expected. That remote database contains one synthetic test account, one MFA fixture and one moderator-grant fixture, with zero sessions. A live INSERT-based session-creation attempt through the connected tool was blocked by its safety checks; no alternate route or bypass was used. No real account or session was created.

To remove the integration-test blocker safely, a separate **local Miniflare D1 binding** test was added. CI applies the prerequisite schema and moderator migration to an ephemeral Miniflare database, starts the test Worker module inside the Workers runtime, and exercises the actual adapter through the D1 binding. The integration now passes session creation, SHA-256-only token persistence, session resolution, revocation and idempotent second revocation. This test also exposed and fixed a real parameter-count bug in the session INSERT: the SQL has six placeholders, and the adapter now binds exactly six values. The test is local and ephemeral; it does not write to the remote test D1 database.

The migration remains unapplied to production D1. No moderator grant was created for a real user, no session was issued to a real user, and no Worker route or login flow is wired. A future route must still verify credentials and MFA, enforce CSRF/origin checks, set the exact secure cookie policy, and handle cookie clearing on logout.
The session token lifecycle now includes `createModeratorSessionCredential()`: it generates 256 bits with Web Crypto, returns the raw base64url token only for the cookie response, and returns a persistence record containing only the SHA-256 token hash plus the moderator reference and server timestamps. The authenticator hashes the cookie token before calling `resolveSession(hash)`, so the resolver must query by the stored hash and join the current moderator user record. Never store or log the raw cookie token. This helper does not itself issue a login cookie, verify a password, perform MFA enrollment, or persist a session; those remain server-route responsibilities. The adapter returns an `individual_moderator` actor reference derived only from the server-resolved user. The existing shared-key adapter remains explicitly labelled `shared_admin_key`. The two identities must never be conflated. The review submission service already consumes the server-injected `authenticateModerator` callback, so a Worker integration can switch to this named-session adapter without changing the browser payload. No moderator account, login UI, MFA enrollment, cookie issuance, D1 session table, route, or production permission has been created by this isolated code.

OWASP recommends cookie-based session identifiers with Secure, HttpOnly and SameSite attributes, server-side expiry and revocation, and protection of stored session secrets. [OWASP Session Management Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## Isolated moderator password + MFA login boundary

`moderator-login-service.mjs` now provides a server-injected two-step login boundary for a future moderator route. The password callback must validate the current account and active moderator grant using server-side data; the service refuses ordinary users, inactive accounts, unverified email addresses and accounts without enrolled MFA. It then asks a trusted callback to create the existing opaque, short-lived MFA challenge. The MFA callback must consume that challenge once, validate the TOTP or unused recovery code against server-side records, and return the authenticated moderator identity and server verification time. Only after that succeeds does the service ask the D1 session store to create a hashed session and return the `__Host-pp_admin_session` cookie.

The service enforces POST, exact HTTPS Origin, JSON content type, bounded request body, input shapes and a mandatory server-side rate-limit callback. It rejects unexpected browser-supplied identity/role fields and accepts only the existing 64-character hexadecimal MFA challenge format; challenge expiry is bounded to five minutes. It never accepts a user ID, role, moderator grant, MFA timestamp or session token from the browser. The cookie is Secure, HttpOnly, SameSite=Strict, Path=/, host-only and eight hours maximum; logout clears that exact cookie. Tests cover the password/MFA separation, no session before MFA, moderator-grant and MFA-enrollment checks, foreign/missing Origin, method/content type, invalid/future MFA timestamps, rate limiting, cookie flags and logout clearing.

**Important integration constraint:** this module is not wired into `worker.js`. The current public login/MFA endpoints issue the existing bearer-style user session, not this moderator cookie. The new flow must be mounted behind a same-origin Pages Function or equivalent same-origin route; a cross-origin Worker fetch is not compatible with the intended SameSite=Strict host-only cookie model. The production callback implementations must reuse existing password hashing, one-time challenge, TOTP/recovery-code consumption and rate-limit primitives without weakening their checks. No moderator login route, cookie, moderator account, or production D1 write has been activated.

## Audit attribution and event contract

The review service now builds an allow-listed `pinkqueenplus.audit-event/1.0` event using one server timestamp for both the review record and audit event. It records actor type/reference, opportunity reference/version, moderation and ownership decisions, publisher availability window, contact permission and a bounded sanitized note. It intentionally excludes credentials, tokens, email addresses, request bodies and arbitrary client fields. A strict JSON Schema is provided at `schemas/publisher-review-audit-event.schema.json`.

The current `X-Admin-Key` mechanism can only be represented honestly as actor type `shared_admin_key` with the stable reference `shared_admin_key`; this identifies use of the shared credential, not the human operator. The adapter does not pretend otherwise. Individual attribution requires a future named moderator account/session. The event builder is not a tamper-proof or cryptographically signed log; persistence must store the review and audit event atomically, restrict read/write access, and protect records from modification/deletion.

The submission service expects the persistence callback to commit the review and audit event together. The current isolated tests use in-memory mock persistence only. There is still no production endpoint, D1 migration, live persistence or deployment.

OWASP recommends recording when, who, what and outcome for audit events, while excluding secrets and protecting log integrity. Reference: [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html).

## Data minimization

The output contains an opaque candidate ID and fields required by the existing matching engine only. It does not include publisher contact routes, owner IDs, email addresses, private evidence contents, or credentials. The function only prepares a local match-preview object; it does not persist, publish, reserve, send, or contact.

## Test command

```sh
node --check opportunity-match-gate.mjs
node --test tests/opportunity-match-gate.test.mjs
```

## Release boundary

This branch is based on `main`, isolated from the large AI feature branch. Passing tests do not mean the feature is merged, deployed, connected to production D1, or populated with real approved inventory. A positive fixture is synthetic test data only.
