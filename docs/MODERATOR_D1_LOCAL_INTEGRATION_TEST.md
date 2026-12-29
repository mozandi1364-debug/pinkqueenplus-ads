# Moderator D1 Local Binding Integration Test

This test exercises `moderator-session-d1-store.mjs` through an actual Wrangler local D1 binding, rather than a mocked `prepare/bind/first/run` object.

## Scope

- Uses Wrangler local D1 only (`--local`); no Cloudflare account credentials or remote D1 calls.
- Creates prerequisite user/MFA tables and applies the moderator session migration to an isolated local database.
- Starts a test-only Worker bound to that local database.
- Tests moderator grant seeding, session creation, SHA-256 token-hash persistence, resolution, revocation and idempotent revocation.
- The Worker exposes only test routes and is not deployed or referenced by production configuration.

## Run

```sh
npm install --no-save --no-package-lock wrangler@4
npx wrangler d1 execute pinkqueenplus-moderator-auth-local-test --local --config tests/d1-local/wrangler.jsonc --file tests/d1-local/prerequisites.sql
npx wrangler d1 execute pinkqueenplus-moderator-auth-local-test --local --config tests/d1-local/wrangler.jsonc --file migrations/20261230_moderator_sessions.sql
npx wrangler dev --local --config tests/d1-local/wrangler.jsonc --ip 127.0.0.1 --port 8787
```

In another terminal, run:

```sh
node scripts/test-moderator-d1-local.mjs
```

## Security boundary

The fixture Worker is for local CI only. Its test endpoints do not implement production authentication and must never be deployed. The local database is separate from all remote Cloudflare D1 databases. Passing this test improves confidence in D1 binding semantics but does not validate remote production configuration or authorize a production migration.
