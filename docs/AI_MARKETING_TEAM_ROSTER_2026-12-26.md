# PinkQueenPlus Ads — Free AI Marketing Team (evaluation and activation plan)

**Date:** 2026-12-26  
**Branch:** `free-ai-marketing-team-v1`  
**Status:** Tool selection and role design only. No external agent has been installed, granted credentials, or deployed by this document.

## Decision

Do not "hire every AI repository". GitHub repositories are software, not free remote employees: they need compute, permissions, credentials, maintenance and human review. Many projects are prompt collections, wrappers around paid APIs, abandoned experiments, or unsafe autopublishers. The project will use a small, interoperable team with measurable deliverables and no paid AI/API dependency.

The existing PinkQueenPlus architecture remains authoritative: Cloudflare Worker + D1, GitHub Pages, existing bounded publisher-discovery pipeline, local Ollama experiments, and Playwright/GitHub Actions quality checks. No replacement framework is introduced in this phase.

## Proposed team roster

| Role | Selected implementation | Activation | Concrete output | Guardrail |
|---|---|---|---|---|
| Team coordinator | Existing Worker Cron + bounded D1 tasks; later evaluate Cloudflare Agents (MIT) | Existing deterministic jobs remain; Cloudflare Agents is deferred | Prioritized task queue, idempotent runs, execution records | No new Durable Objects or production migration in this phase |
| Publisher discovery researcher | Existing `publisher_discovery_pipeline.py` + local Ollama | Code exists; live pilot has not yet produced a valid prospect | Official advertising-page candidates with exact quotes, source URL, domain dedup and failure reason | Robots, same-origin/public HTTPS, per-host delay, no 403 bypass, no contact harvesting |
| SEO / search-growth analyst | `seo-autopilot` (MIT, Node 20+, 38 specialist roles) as a read-only trial | Candidate only; needs owner-authorized Google Search Console property access; some advanced features need optional provider keys | Search-query opportunities, page/index audit, keyword gaps, prioritized draft PRs | Autopilot disabled; no automatic merge, publishing, outreach, indexing writes or paid keys |
| Search analytics connector | `seo-stack-mcp` (MIT, self-hosted) | Deferred; project maintenance/activity and credential requirements need further verification | Read-only GSC/GA4/Bing summaries when credentials are available | No credentials in Git; use read-only scopes |
| Content and AI-citation strategist | Selected role definitions from `agency-agents` (MIT prompt/skill collection) | Reference material only; not a running agent service | Evidence-backed article briefs, publisher onboarding copy, FAQ and AI-search citation improvements | Drafts only; cite sources; never invent metrics, rates, claims or testimonials |
| QA / conversion journey tester | Existing Playwright workflows | Already used in CI | Build, browser journeys, responsive checks and regression artifacts | Staging/test identities only; no synthetic public marketplace activity |
| Local model operator | Ollama (MIT) + approved open-weight model | Existing local-first path | Structured extraction and bounded draft assistance without hosted token charges | Device RAM/CPU/GPU and electricity are still costs; no assumption of always-on compute |
| Security / evidence reviewer | Existing GitHub Actions, unit tests and human review | Existing CI gates | Validate schema, provenance, source quotes, permissions, no-secret leakage | Fail closed; do not merge/deploy automatically |

## Repository evaluation

### Selected for controlled use

1. **SEO Autopilot — https://github.com/bishal-paul-git/seo-autopilot**
   - MIT; repository README/package identifies version 2.22.1 and Node 20+.
   - Describes 38 specialist agents, Search Console-driven research, technical SEO, content optimization and GitHub PR-based implementation.
   - Its README says most jobs use the site's own Search Console data; advanced competitor/rank/AI features may need external keys. It also explicitly says provider integrations were tested with recorded responses rather than all being live-tested.
   - Use only a pinned, reviewed, read-only trial after Search Console access is authorized. Keep `SEO_AUTOPILOT` off. Never copy its autopublish defaults.

2. **Cloudflare Agents — https://github.com/cloudflare/agents**
   - MIT and actively maintained at review time; fits the current Cloudflare environment.
   - Defer adoption until a real need for durable agent sessions or stateful workflows exists. It requires a deliberate Durable Objects/bindings design and is not a drop-in "free AI workforce".

3. **Ollama — https://github.com/ollama/ollama**
   - MIT local model runtime; already aligned with the existing local-first extraction pipeline.
   - Keep one model runtime and one bounded pipeline instead of running several heavyweight agent frameworks at once.

4. **Playwright — https://github.com/microsoft/playwright**
   - Continue using the existing CI browser tests; no new browser framework is needed.

5. **Agency Agents — https://github.com/AlexOOP/msitarzewski-agency-agents**
   - MIT collection of role/skill prompts, not a hosted workforce or autonomous service.
   - Reuse only relevant marketing/search/citation role ideas after review; do not install the entire collection as executable code.

### Not selected now

- **AdClaw:** marketing-team concept is relevant, but the inspected repository had low adoption and its last recorded push was months older than this review. Not a reliable production dependency yet.
- **seo-stack-mcp:** useful read-only GSC/GA4/Bing connector idea, but inspected repository activity was older and it requires Google/Bing credentials. Re-evaluate after a maintenance and security check.
- **CrewAI / LangGraph JS / smolagents:** credible open-source frameworks, but adding another orchestrator now duplicates the existing Worker Cron + D1 + Python pipeline and increases maintenance. Select at most one later if measured workflow complexity requires it.
- **Hermes Agent:** MIT source, broad general-purpose agent runtime, but unnecessary for the current site-specific bounded tasks; it is not a free hosted worker and still needs a machine/model/provider configuration.

## Work sequence and acceptance metrics

### Phase 1 — discovery evidence (current priority)
- Continue manual targeted discovery in parallel with the compliant crawler.
- Every candidate must have an official publisher URL and a dated evidence capture.
- Normalize and deduplicate domains against the full existing ledger, not merely the latest batches.
- Report separately: seeds, fetched official pages, evidence-qualified prospects, rejected/duplicate rows, and confirmed inventory (expected to remain zero until publisher confirmation).
- Acceptance: at least 200 new, fully documented, deduplicated prospects before a milestone report; never count a search result alone as a completed prospect.

### Phase 2 — SEO measurement (blocked on owner access)
- Connect the PinkQueenPlus Ads property to Google Search Console with read-only access.
- Baseline clicks, impressions, CTR, average position, indexed URLs and country/device splits.
- Rank opportunities by actual impressions and page relevance; produce draft changes as PRs.
- No ranking or traffic guarantees. No automatic publishing.

### Phase 3 — content and trust growth
- Build evidence-backed advertiser/publisher guides, sector landing pages and FAQs.
- Every page must use real marketplace capabilities and avoid invented inventory, metrics, prices or outcomes.
- Human approval before merge/publish.

### Phase 4 — conversion and supply growth
- Measure real sessions, signup starts/completions, publisher submissions, moderation approvals and advertiser inquiries.
- Keep page views, clicks, unique people, leads and sales as distinct metrics.
- No fabricated accounts, reviews, listings or conversion events.

## Global permission policy

- No paid service, paid API, paid model endpoint or subscription is required by this plan.
- "Free" software does not make compute, storage, bandwidth, electricity, Google quotas or GitHub Actions minutes unlimited.
- No cold email, unsolicited DM, contact scraping, account creation, mass posting or outreach.
- No production Worker/D1 mutation, public listing creation, automatic moderation, automatic merge, automatic publish, payment feature, or protected-branch change.
- All code changes stay in this feature branch/PR until tests and human review pass.
- A model's answer is a proposal, never evidence. Evidence is the captured source page, exact quote, timestamp and URL.

## Review evidence

- GitHub repository metadata and source files were checked for Cloudflare Agents, Ollama, CrewAI, smolagents, AdClaw, SEO Autopilot, SEO Stack MCP, Hermes Agent and Agency Agents on 2026-12-26.
- SEO Autopilot README and package metadata were read directly. Its README discloses its own API-key requirements and testing limitations.
- This document does not claim that any third-party agent has joined, run, produced results, or been deployed.
