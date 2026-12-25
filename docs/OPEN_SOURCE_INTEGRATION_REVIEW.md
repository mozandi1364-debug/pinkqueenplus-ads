# Open-source integration review

**Reviewed:** 2026-12-25  
**Scope:** Practical, low-cost tools for PinkQueenPlus Ads and the future Pinky Intelligence service.  
**Status:** Evaluation only. This document does not install dependencies, change production services, or authorize external outreach.

## Executive decision

Do not replace the current Cloudflare Worker + D1 architecture with a large agent framework yet. The highest-value near-term use of mature open-source projects is stronger end-to-end testing and a carefully staged path for durable AI workflows.

The existing capability registry already reports Cloudflare Workers AI EmbeddingGemma 2 for optional multilingual publisher matching, with a strict estimated 500-neuron daily budget and a rules-only fallback. Keep that bounded matching path; do not add another model provider just to duplicate it.

## Shortlist

| Project | License / activity checked | Potential value | Decision |
|---|---|---|---|
| [Cloudflare Agents](https://github.com/cloudflare/agents) | MIT; release 0.38.1 published 22 Dec 2026 | Durable Objects-based stateful agents, schedules, MCP, workflows, sub-agents and observability, native to Cloudflare Workers | **Evaluate later for Pinky Intelligence**, not for the current marketplace API. It requires Durable Objects bindings and a deliberate state/migration design. |
| [Playwright](https://github.com/microsoft/playwright) | Apache-2.0; active npm releases | Repeatable browser journeys, isolated accounts, mobile/desktop checks, screenshots and traces | **Use now for test coverage.** Prior CI checks passed browser smoke, while the two-account auth and MFA staging suites were skipped. Make those suites runnable against staging only, with dedicated test identities and secrets. |
| [Mastra](https://github.com/mastra-ai/mastra) | Core mostly Apache-2.0, with Enterprise-licensed `ee/` areas; active releases | TypeScript agents, workflows, memory, MCP and evaluations | **Do not adopt now.** It is a substantial additional runtime/storage surface; the repository also says pull requests are limited to collaborators. Reconsider only if Pinky Intelligence outgrows a small Worker-native workflow. |
| [Ollama](https://github.com/ollama/ollama) | Open-source local model runtime | Local model experiments and private prototyping | **Optional developer-lab tool only.** It is not a model runtime that can simply be embedded in a Cloudflare Worker. A separate capable always-on machine would be needed for hosted inference. |
| [LangGraph JS](https://github.com/langchain-ai/langgraphjs) | Open-source JavaScript/TypeScript orchestration library | Durable stateful agent graphs and human approval points | **Defer.** Useful patterns to study, but it would add framework and persistence choices before there is evidence that the current bounded workflow needs them. |

## Recommended implementation sequence

### 1. Quality gate — first

- Keep the existing browser smoke and API health checks.
- Make the two-account authentication isolation suite and MFA staging E2E suite executable in CI.
- Run only against a dedicated staging environment; never create synthetic public listings or test production user data.
- Cover signup, verification delivery, sign-in, sign-out, password recovery, MFA enrollment/verification/replay rejection, account isolation, listing ownership and private-message isolation.
- Store test credentials only as GitHub Actions secrets. Never put passwords, TOTP seeds, recovery codes, API tokens or personal data in source control or workflow logs.
- Publish test artifacts (screenshots/traces) only after scrubbing secrets and personal data.

### 2. Pinky Intelligence — after quality gates

Start with the existing Worker and D1. Keep the first agent read-only and tool-scoped:
- explain marketplace rules and help publishers complete listings;
- suggest category/country/language matches using approved public listing fields;
- generate campaign checklists and UTM links;
- explain why a match was suggested;
- require human approval before any message, moderation action, or external outreach.

Only evaluate Cloudflare Agents when a durable per-user or per-campaign state machine, resumable workflows, or real-time agent sessions are actually needed. If adopted, use a separate Worker/branch and preserve the existing API contract and D1 records.

### 3. Growth measurement — real outcomes only

- Track aggregate page views and clearly labelled interaction events.
- Keep redirect-request counts distinct from unique-human clicks.
- Do not infer impressions, reach, conversions or revenue from page views.
- Do not scrape contacts, mass-message communities, buy stars, create fake accounts, or fabricate listings.
- Invite real publishers through opt-in channels and record consent and source attribution.

## License and community contributions

The repository now includes the MIT License, added with the owner's explicit approval. The license applies to the project code and documentation covered by the repository's LICENSE file. Third-party assets, trademarks, brand materials, secrets, user data and external dependencies remain subject to their own rights and terms.

The project may now invite external code contributions under the repository's contribution process. Contributions should include clear tests and must not introduce paid dependencies, expose credentials, fabricate marketplace activity, or change production behavior without review.

## External project contribution policy

Use upstream projects as dependencies or documented references where their licenses permit. Do not send generic feature requests or unsolicited pull requests. Cloudflare Agents currently asks users to report bugs or request features through issues/discussions and says it is not accepting external pull requests; Mastra also limits pull requests to collaborators. Only open an upstream issue when there is a reproducible defect or a focused question.

## Evidence checked

- Cloudflare Agents repository and its 0.38.1 release (22 Dec 2026).
- Playwright repository and npm package metadata.
- Mastra repository, contribution guidance and 1.91.0 release (18 Dec 2026).
- Ollama and LangGraph JS project documentation.
- PinkQueenPlus Ads `status/capabilities.json` revision `2026-12-25.3`.
- PinkQueenPlus Ads README and Community Launch Kit.

This is an engineering evaluation, not a claim that any external project has joined the team or that any new integration has been deployed.
