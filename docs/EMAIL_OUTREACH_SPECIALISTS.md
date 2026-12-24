# Email Outreach Specialist Agents

## Purpose
Create respectful, evidence-led business outreach for PinkQueenPlus Ads. This is a review-first preparation system, not an autonomous bulk-mailer.

## Seven bounded specialists
1. **Language agent** — select language from an explicit preference or reliable business/site signal; otherwise ask for review. It does not infer language from a person's name.
2. **Culture/context agent** — check locally appropriate business etiquette using documented, non-sensitive public context. Never stereotype a country or infer religion, ethnicity, politics, health, income or personality.
3. **Local-market agent** — summarize only evidenced public market context relevant to the business's location; attach source and date. No unsupported claims about local demand.
4. **Industry/role agent** — identify the business's stated industry, audience and likely advertising fit from supplied/public business descriptions.
5. **Communication-style agent** — choose concise/formal/direct/warm style from observable business communication (e.g. the business's own website), not psychological profiling of a person.
6. **Copywriter agent** — draft a short, truthful, localized invitation explaining the free marketplace and a relevant reason for contact. No fake familiarity, fabricated metrics, urgency tricks or guaranteed outcomes.
7. **Quality/compliance gate** — validate factual support, language consistency, personalization evidence, sender identity, contact permission, suppression/opt-out status and applicable jurisdiction review. Block uncertain cases.

## Orchestration and cost controls
- Each specialist is a small, independent task with a strict input/output contract.
- Run only agents relevant to the available evidence; reuse cached analyses until source data changes.
- Use deterministic checks first. Any later model inference must be bounded, logged, and must not invent facts.
- Batch work with explicit per-run ceilings, retry limits and idempotency keys.
- Store evidence references and timestamps, not speculative personal profiles.

## Contact and sending safeguards
- Accept contacts from user-supplied lists, inbound enquiries, or reviewed public business contact sources; do not scrape or harvest personal addresses.
- A public email address is not, by itself, proof of permission to send marketing. Require a recorded permission basis and jurisdiction review before any send eligibility decision.
- Respect opt-outs, bounces and complaints globally; suppress before drafting and again immediately before sending.
- Initial release creates analyses and drafts only. It never sends mail automatically.
- Human approval is required for every outbound message until a separately reviewed policy and explicit owner authorization enable a narrowly scoped send workflow.
- No sensitive-trait inference, manipulative psychological targeting, mass-mail defaults, or hidden tracking pixels.

## D1 storage
Apply `migrations/20261224_email_outreach_specialists.sql` once. The migration is additive and creates only `pp_outreach_*` tables. It does not alter marketplace, user, campaign, Gmail bridge, or existing Hive tables.

## Release plan
1. Schema and contracts (this branch).
2. Implement deterministic specialist functions and unit tests.
3. Add admin-only review UI/API and evidence display.
4. Test with synthetic contacts only; verify suppression and approval gates.
5. Deploy only after test results and owner review. Gmail bridge remains disconnected from automated campaign dispatch.
