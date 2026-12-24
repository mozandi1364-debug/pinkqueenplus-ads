# PinkQueenPlus Ads — Free AI Agent Recruitment Plan

Date: 2026-12-24
Status: Research and isolated planning only. No production deployment or external account creation has been performed.

## Objective

Add useful AI-assisted capabilities to PinkQueenPlus Ads without creating a paid-service dependency, weakening security, inventing marketplace activity, or giving agents unrestricted production access.

"Free" is evaluated in three separate dimensions:
1. Open-source software license.
2. Free inference allowance (if any), including limits and data-use terms.
3. Free hosting/runtime capacity.

A project is not classified as fully free merely because its source code is open.

## Existing foundation

The current Worker already contains a deterministic Hive task system and 1,000 scoped quality-agent definitions. These are rule-based micro-agents, not 1,000 independent LLM instances. Existing outreach specialists are evidence-led deterministic functions and do not call external AI providers. Preserve this foundation; use LLMs selectively where language understanding or synthesis adds measurable value.

## Initial candidate roster

| Candidate | Intended role | Cost model | Initial decision |
|---|---|---|---|
| Cloudflare Workers AI | Default hosted inference experiment close to the existing Worker/D1 stack | Free allocation currently documented as 10,000 Neurons/day; model-specific exclusions and caps apply | First provider to benchmark; never assume unlimited |
| Ollama | Local model runtime and private/offline experiments | Free software; compute and device capacity are the constraint | Optional developer-side test, not a production dependency |
| OpenCode | Coding assistant for repository exploration and bounded implementation tasks | MIT-licensed tool; model/provider may cost money unless local/free inference is used | Candidate for isolated branch work only |
| Aider | Git-aware pair-programming and test-fix assistant | Apache-2.0 tool; model/provider may cost money unless local/free inference is used | Alternative coding agent; compare against OpenCode |
| LangGraph JS | Stateful orchestration, checkpoints, resumable workflows and human approval gates | Open-source framework; inference and hosting costs are separate | Evaluate before adopting; avoid unnecessary framework overhead |
| CrewAI | Role-based multi-agent prototyping | Open-source core; model and hosting costs are separate | Secondary comparison, not initial production choice |
| OpenHands | Sandboxed software-engineering agent | Open-source project; practical runtime may require additional compute | Research only until sandbox and resource cost are proven |

Reference projects and documentation:
- OpenCode: https://github.com/anomalyco/opencode
- Aider: https://github.com/Aider-AI/aider
- LangGraph JS: https://github.com/langchain-ai/langgraphjs
- CrewAI: https://github.com/crewAIInc/crewAI
- OpenHands: https://github.com/All-Hands-AI/OpenHands (repository has moved to the OpenHands organization)
- Ollama: https://ollama.com/
- Cloudflare Workers AI pricing: https://developers.cloudflare.com/workers-ai/platform/pricing/

## Proposed specialist roles

1. **AI Orchestrator** — routes bounded tasks, records evidence, handles retries and pauses for human approval.
2. **Code Review Agent** — reads code, identifies a small issue, proposes a patch on an isolated branch; cannot merge or deploy.
3. **Security Agent** — reviews authentication, authorization, privacy, rate limits, headers and dependency risks; findings require reproducible evidence.
4. **QA Agent** — proposes and runs tests in CI or an isolated environment; cannot alter production data.
5. **SEO and Accessibility Agent** — checks metadata, structured data, crawlability, semantic HTML, keyboard access and accessibility regressions.
6. **Publisher Matching Agent** — suggests matches using declared categories, languages, geography and evidence; never fabricates audience metrics or inventory.
7. **Market Research Agent** — summarizes sourced public market information with dates and source URLs; no contact harvesting.
8. **Localization Agent** — drafts language-appropriate copy from verified business content and explicit language preference; never infers personal identity or culture.
9. **Support Drafting Agent** — drafts replies for human review; cannot make commitments or change accounts.
10. **Campaign Analyst** — summarizes actual platform events only; distinguishes observed, self-reported and independently verified metrics.

## Evaluation scorecard

Every candidate must be tested on the same small, non-sensitive task set:
- Correctness and evidence traceability.
- Repeatability and regression rate.
- Persian and English quality.
- Latency and free-quota consumption.
- Privacy and data-retention terms.
- Ease of running on the existing Cloudflare/GitHub architecture.
- Failure handling and observability.
- License and maintenance activity.

No candidate is promoted based only on GitHub stars, marketing claims, or benchmark scores.

## Safety and operating rules

- No production writes, deployments, account creation, email sending, or external outreach by an AI agent without explicit human approval.
- No secrets, authentication tokens, private messages, or unnecessary personal data sent to third-party model providers.
- Public prospect research must use legitimate public business sources; no scraping personal emails or mass unsolicited messages.
- No fabricated users, listings, traffic, impressions, clicks, reviews, or campaign results.
- Every agent task must have a narrow scope, timeout, resource ceiling, evidence record, and rollback path.
- Agent output is a proposal, not proof. Critical findings need reproducible tests or human verification.
- Existing branch `3d-hero-reference` and PR #3 remain untouched.
- All implementation proceeds by a separate branch and pull request. Production remains unchanged until CI and human review pass.

## Rollout sequence

### Phase 1 — Inventory and benchmark
Confirm the actual Worker bindings, current free quotas, model availability, repository licenses and maintenance status. Run a small non-sensitive benchmark against Cloudflare Workers AI and one alternative provider if its free tier is verifiable.

### Phase 2 — Minimal prototype
Implement only a small, isolated AI task adapter and three narrow pilots:
- security finding explanation,
- bilingual support-copy draft,
- publisher/listing relevance explanation.

Keep deterministic checks authoritative. LLM output must be schema-validated and tagged with provider, model, timestamp, token/quota use and evidence references.

### Phase 3 — Controlled integration
Add queue-based execution with per-task limits, deduplication, audit events, retry ceilings and human approval. Test against a separate D1 database and test Worker.

### Phase 4 — Promotion
Open a PR, run CI and security checks, inspect the diff, and request human approval. Deploy only after explicit approval and a verified rollback point.

## First live benchmark outcome (2026-12-24)

A live, synthetic-only inference benchmark was run through the Cloudflare account REST API. Four requests across GLM-4.7-Flash, Gemma 4 26B, and Llama 3.1 8B were accepted, but none produced a valid, usable structured response for the test contract. The two reasoning-oriented responses exposed long reasoning text with empty assistant content; the Llama response was malformed and irrelevant. Total reported usage across seven requests was approximately 48.95 Neurons. Granite 4.0 H Micro produced complete JSON in a small sample but failed a core policy-classification test; it is only a candidate for further low-risk drafting tests, not approved for policy or production integration. The account's existing production Worker currently has no AI binding; no binding was added. Full details are in [AI_PROVIDER_BENCHMARK_2026-12-24.md](./AI_PROVIDER_BENCHMARK_2026-12-24.md).

## Current execution record

- Confirmed main branch head: `8231d702d547ca156c1a181d18ea4add6e4b2543`.
- Created isolated branch: `ai-agent-recruitment-2026-12-24`.
- No files changed on main.
- No production Worker, D1 data, user account, email provider, or live campaign changed.
- No AI provider account or paid service was created.
- Candidate tools are not yet installed or connected; provider access and free quotas still require controlled tests.
