# AI Provider Benchmark — First Live Test

Date: 2026-12-24
Environment: Cloudflare account API, isolated synthetic prompts only.
Production Worker/D1: read-only inspection; no production writes or deployments.

## Account and architecture findings

- Existing Worker: `pinkqueenplus-ads-api`.
- Its current live bindings are D1 (`DB`) and two Gmail Bridge secrets.
- No Workers AI binding is currently configured on that Worker.
- The Cloudflare Workers AI REST endpoint is accessible from the connected Cloudflare account.
- The Cloudflare pricing documentation currently states 10,000 Neurons/day on Workers Free; usage beyond that requires Workers Paid. Some models explicitly require Workers Paid. Daily reset is 00:00 UTC.
- The current model catalogue includes multiple text-generation models. Catalogue presence alone does not establish free-plan eligibility; model-level paid-plan requirements must be checked.

## Live inference tests

All prompts used synthetic, non-personal examples. Four inference requests were run against the account's Workers AI endpoint.

| Model | Request accepted | Output quality / contract | Result |
|---|---:|---|---|
| `@cf/zai-org/glm-4.7-flash` | Yes | Returned internal reasoning in the reasoning field, no usable assistant content; hit output limit | Fail |
| `@cf/zai-org/glm-4.7-flash` (JSON mode) | Yes | JSON mode did not produce usable JSON; reasoning consumed output budget and content remained null | Fail |
| `@cf/google/gemma-4-26b-a4b-it` | Yes | Returned reasoning text and empty content; output truncated | Fail |
| `@cf/meta/llama-3.1-8b-instruct` (resolved to fast-v2) | Yes | Returned malformed/inappropriate code-like text rather than requested JSON | Fail |

Total reported consumption: approximately 42.17 Neurons across the four requests. This is a tiny sample, not a performance or cost guarantee.

## Decision

**Do not connect any of these tested models to production yet.** The API is reachable, but the tested responses failed the basic structured-output contract. A JSON parser and schema validator would reject them; silently accepting them would be unsafe.

The deterministic outreach specialists and 1,000 deterministic quality microagents remain authoritative. Do not replace their evidence gates or human approvals with these model outputs.

## Next candidate gates

1. Test another eligible Workers AI model with the same Persian/English benchmark and strict parse validation.
2. Test GitHub Models only if a suitable read-only inference credential and current free quota are available; do not assume the GitHub App connection is an inference token.
3. Consider Ollama only as an optional local development runtime. Its software is MIT-licensed, but the user's Android/Termux device is not assumed to have enough RAM/compute for useful LLM inference.
4. Consider LiteLLM only if multiple providers are actually adopted; it is an open-source gateway, not a free inference provider.
5. Keep all inference behind a separate test adapter and never send secrets, private messages, user data, or production records to a model during benchmarking.

## Explicit non-actions

- No production Worker binding was added.
- No production D1 data was changed.
- No AI agent was given write, deploy, email-send, account-creation, or outreach permissions.
- No emails were sent.
- No provider account or paid plan was created.
- No claim is made that any LLM agent is operational in the live site.


## Additional provider and tooling review

| Candidate | Verified status as of 2026-12-24 | Decision |
|---|---|---|
| GitHub Models | Official GitHub documentation says the service was fully retired on 2026-07-30; its playground, catalogue and inference API are unavailable | Remove from shortlist; do not build against it |
| GroqCloud Free | Official rate-limit documentation currently lists 10 RPM and 100 RPD for the listed free text models, including GPT-OSS 120B/20B and Qwen 3.8 27B; limits are organization-level and can change | Strong next external inference candidate, but only after creating/connecting a free API key and checking the account's live limits |
| Gemini API Free | Official pricing page says selected models have free input/output tokens, but model availability is limited; free-tier prompts/responses may be used to improve Google's products. API key required. | Candidate for public/synthetic tasks only; do not send private user, account, campaign or message data |
| Ollama | MIT-licensed local runtime; software itself is free, but model weights, hardware and energy are separate constraints | Optional local test; not suitable as a production service on the current phone without a measured feasibility test |
| LiteLLM | MIT-licensed open-source gateway; supports routing and budget controls, but does not provide free model inference by itself | Defer until at least two providers pass quality tests |
| Aider | Apache-2.0 terminal coding assistant; model/API cost is separate | Optional developer tool, not a production agent |
| OpenCode | MIT-licensed coding agent; model/API cost is separate | Optional developer tool, not a production agent |

Important privacy distinction: Google's current Free tier states that submitted content may be used to improve its products, while its Paid tier states it is not used for that purpose. This makes the Free tier unsuitable for confidential production data even if it is free of charge.

## Revised shortlist and next gate

1. Keep Cloudflare Workers AI as the closest-to-stack inference route, but do not integrate the three tested model endpoints until a model passes strict JSON parsing, factuality, and Persian/English tests.
2. GroqCloud Free is the next provider worth testing because its currently documented free limits are explicit. It still requires a provider account/API key; no key is available in the repository or Worker bindings.
3. Gemini Free is restricted to public or synthetic test content because of its data-use terms.
4. GitHub Models is removed because it has been retired.
5. Keep Ollama, LiteLLM, Aider and OpenCode classified as tools/runtime rather than free inference providers.


## Additional live test: Granite 4.0 H Micro

Three additional synthetic requests were run against `@cf/ibm-granite/granite-4.0-h-micro`.

| Test | Output contract | Semantic quality | Result |
|---|---|---|---|
| Persian recommendations | Valid JSON; complete response | Mostly relevant, but included confusing or unsupported claims in the prohibited list | Partial |
| Advertising-claim classification | Valid JSON; exact keys and IDs | Incorrectly classified a free basic listing as forbidden and a self-reported audience figure as allowed | Fail |
| Short structured response | Valid JSON; complete response | Format followed, but the prior classification error means the model is not reliable for policy decisions | Partial |

Reported usage for these three requests: approximately 6.77 Neurons. Combined usage across all seven requests: approximately 48.95 Neurons.

**Updated decision:** Granite 4.0 H Micro is the first tested model to return complete, syntactically valid JSON in this small sample. It still failed a core PinkQueenPlus policy classification test. It may be evaluated further for low-risk drafting or summarization only, behind strict validation and human review; it is **not approved** to decide listing eligibility, publisher verification, ad claims, moderation, outreach permission, or account actions.


## Model lifecycle check

A request to `@cf/meta/llama-3.2-3b-instruct` was rejected by the live API with HTTP 410 because Cloudflare deprecated that model on 2026-11-20. No inference was performed and no Neurons were consumed by this rejected request. This confirms that model catalogue references and older examples must be checked against the live model lifecycle before implementation.


## Campaign-specialist task tests

Further synthetic campaign tasks were run using Granite 4.0 H Micro and Llama 4 Scout.

- Granite generated a publisher acquisition plan but invented paid upgrade options, revenue-growth opportunities, testimonials, case studies and auditor reviews that are not part of this product. Its advertiser plan invented pay-per-click and cost-per-impression models, dedicated support and guaranteed-quality traffic. Its geographic plan suggested paid advertising and email marketing despite explicit no-paid/no-cold-email constraints. These outputs were rejected.
- Granite's draft for Hamburg was not actually written in German despite an explicit German-language requirement. Rejected.
- Llama 4 Scout produced a short German draft, but the first version implied real results; a revised version renamed the brand to "PinkQueen+" and used imprecise product wording. Neither version is approved for publication.
- Llama 4 Scout's broad organic growth plan proposed arbitrary engagement thresholds and community posting without enough platform-rule verification. Its KPI plan suggested gross transaction volume and an arbitrary 70% retention threshold despite the product having no payment processing and no baseline. Rejected.
- A separate short micro-agent run suggested paid upgrades and used transaction-volume metrics, despite constraints. Rejected.
- A short compliance review passed the explicit no-spam/no-fabrication policy, but this does not establish that the model can reliably generate a complete campaign.

Additional reported usage for these campaign tasks and reviews was approximately 159 Neurons. Combined campaign and model-evaluation usage is approximately 208 Neurons, subject to provider rounding.

**Operational conclusion:** use LLMs for bounded ideation and draft alternatives only. The existing deterministic geography, language/culture, industry, evidence and ethical-persuasion specialists must remain authoritative. Public copy must be manually fact-checked and localized; no model has been authorized to publish, send messages, change profiles, or spend money.
