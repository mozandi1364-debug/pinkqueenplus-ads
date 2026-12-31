# PinkQueenPlus Hive Intelligence

## Current operating model
Hive Intelligence is a D1-backed bounded task coordinator in the PinkQueenPlus Ads Worker. It maintains logical specialist identities, queues, task events, results and quality findings. The Worker Cron Trigger is currently disabled (no active schedules were returned by Cloudflare on 31 December 2026). The scheduled handler remains in the Worker code but is dormant until a trigger is explicitly configured. Each invocation, when enabled, processes bounded work; it does not start an unbounded swarm.

## Logical agents are not concurrent LLM instances
The one-million figure is a logical capacity/namespace, not one million simultaneously running model instances. The 25 December 2026 production snapshot contains:
- 1,000 active logical quality agents.
- 44,850 active logical geographic agents, mapped to 44,850 source-backed geographic units.
- 7,007 persisted Hive tasks: 7,004 done and 3 queued.
- 34 completed workflow runs.

These counts describe D1 identities and persisted work, not 45,850 independent generative AI models. The quality/geographic specialists are primarily deterministic, bounded evaluators.

## Geographic registry
The live D1 registry contains 249 countries/territories, 5,659 admin1 units, 34,927 admin2 units and 4,015 populated places. A parent-integrity check returned zero orphaned references. Village and neighborhood registers are not globally complete. Marketplace listings currently collect country and city; they do not yet collect all administrative levels.

## AI inference layer
Two optional Cloudflare Workers AI features are now deployed:
- Campaign draft generation uses `@cf/meta/llama-3.3-70b-instruct-fp8-fast`, with a maximum of six draft requests and a 9,000-Neuron daily guard. Outputs remain drafts and are subject to validation; they are not sent or published automatically.
- Advertiser semantic publisher matching uses `@cf/google/embeddinggemma-2` with 256-dimensional multilingual embeddings. It reads at most 30 active public listings, combines semantic similarity with explainable rules, and has a separate 100-request / 500-estimated-Neuron daily guard. Embeddings are used in memory and not stored. Sensitive audience targeting is excluded. If the AI binding, model or budget is unavailable, the endpoint falls back to deterministic rules.

The two feature budgets total at most 9,500 guarded Neurons/day before any other account usage. The account's Free Workers AI allowance is 10,000 Neurons/day. The semantic feature was smoke-tested with two synthetic short texts; no production listing or user data was used for that model test.

## Deterministic specialists and authority boundaries
- API health and table inventory.
- Publisher supply and country coverage.
- Active member / advertiser / publisher counts.
- Campaign activity.
- Trust and moderation queue visibility.
- Geographic coverage and parent integrity.

Agents can produce advisory findings and structured task results. They cannot approve listings, suspend users, send outbound messages, create campaigns or alter campaign state without a separately authorized human workflow.

## Database migrations
- `migrations/20261223_hive_intelligence.sql` created the Hive task, event and logical-agent tables.
- `migrations/20261225_semantic_matching_budget.sql` created the semantic daily usage guard.
Both are applied to production D1. The semantic usage table is currently empty.

## Worker integration
The Worker has no active Cron Trigger as of 31 December 2026. Its scheduled handler remains defined but does not run automatically while the trigger list is empty. If a trigger is explicitly re-enabled later, it can invoke bounded Hive, geographic, campaign-operator and AI-draft work. The public marketplace currently has zero users, listings and campaigns, so supply/demand findings remain unresolved. No synthetic inventory is inserted.

Admin endpoints (require the existing admin key; the public admin page remains disabled):
- `GET /api/admin/hive/status`
- `POST /api/admin/hive/tick`

## Safety and limits
- No one-million concurrent model claim.
- No automatic listing approval, suspension, outreach send or campaign publication.
- No scraping of personal contact details.
- No fabricated listings, stars, traffic, reach, conversions or market demand.
- Failed tasks use bounded retries and retain an event record.
- Production progress counters come from persisted task state.
