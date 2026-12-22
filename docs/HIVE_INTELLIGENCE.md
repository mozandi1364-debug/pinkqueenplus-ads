# PinkQueenPlus Hive Intelligence

## What this foundation does
Hive Intelligence is an additive, D1-backed microtask coordinator for the existing PinkQueenPlus Ads Worker. It creates a durable task queue, records task events and outcomes, and exposes admin-only status and manual tick endpoints. A Worker Cron Trigger can invoke the bounded batch runner once per minute.

## One million logical agents
The one-million figure is a logical capacity/namespace for small specialist task identities, not one million simultaneously running model instances or a claim that one million agents are deployed. Tasks are created and executed in bounded batches (maximum five per scheduled invocation). This avoids runaway CPU, D1 contention and unexpected costs. Real AI inference is deliberately not included in this foundation.

## Initial deterministic specialists
- API health/table inventory
- Publisher supply and country coverage
- Active member / advertiser / publisher counts
- Campaign activity
- Trust and moderation queue visibility

Each specialist reads existing marketplace data and writes a structured result. The trust specialist is advisory only: agents cannot approve listings, suspend users, send outbound messages, or change campaign state.

## Database migration
Apply `migrations/20261223_hive_intelligence.sql` once to the existing D1 database. It only creates new `pp_hive_*` tables and seeds five initial tasks. It does not alter marketplace records.

## Worker integration
After the migration is applied and this Worker code is deployed, configure a Cron Trigger of `* * * * *` (once per minute). The Worker scheduled handler creates five small check tasks every minute and processes at most five due tasks per invocation. Completed task and event records older than 30 days are pruned during the daily cleanup window. Without the trigger, tasks can be run manually by an administrator.

Admin endpoints (require the existing `X-Admin-Key`):
- `GET /api/admin/hive/status`
- `POST /api/admin/hive/tick`

## Safety and limits
- No external AI provider, paid inference, scraping, bulk email, fake listings, fake stars or automatic moderation.
- No production content, user, campaign or account mutations are made by the initial specialists.
- Failed tasks use bounded retries and retain an event record.
- A displayed progress counter must come from persisted task state, never from a simulated animation.
- Later expansion should add task fan-out templates, per-country/page checks, approval gates, rate limits and observability before increasing throughput.
