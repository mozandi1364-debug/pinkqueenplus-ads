# Moderator D1 Local Binding Integration Test

This test exercises `moderator-session-d1-store.mjs` through a real Cloudflare Worker runtime and D1 binding simulated by Miniflare, rather than a mocked `prepare/bind/first/run` object.

## Scope

- Uses Miniflare only; no Cloudflare account credentials or remote D1 calls.
- Creates prerequisite user/MFA tables and applies the moderator session migration to an isolated local D1 database.
- Starts the test-only Worker module through Miniflare with a D1 binding.
- Tests moderator grant seeding, session creation, SHA-256 token-hash persistence, resolution, revocation and idempotent revocation.
- The Worker exposes only test routes and is not deployed or referenced by production configuration.

## Run

```sh
npm install --no-save --no-package-lock miniflare@4
node scripts/test-moderator-d1-local.mjs
```

The script creates and disposes its own isolated Miniflare runtime and database for each run.

## Security boundary

The fixture Worker is for local CI only. Its test endpoints do not implement production authentication and must never be deployed. The local database is separate from all remote Cloudflare D1 databases. Passing this test improves confidence in D1 binding semantics but does not validate remote production configuration or authorize a production migration.
