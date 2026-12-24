# Email Outreach Specialist Agents

## Purpose
Prepare relevant, respectful, evidence-backed business email drafts. The current implementation is deterministic and review-first; it does not claim to be an autonomous LLM team and does not send email.

## Eight bounded specialists
1. **Language** — prefer an explicit business language setting, then a site locale, then a script signal from verified website text. Currently only English and Persian are supported. Other or ambiguous languages stop for human translation/review. Never infer language from a person's name or nationality.
2. **Culture and business context** — accept only business-specific notes with a valid source URL and observation date within 180 days. Country alone is never treated as cultural evidence. A human must review contextual claims.
3. **Local market** — accept only dated, sourced facts (valid HTTP(S) URL; no older than 180 days). If no evidence exists, make no local demand, market-size or trend claim.
4. **Industry and role** — preserve declared industry separately from low-confidence keyword suggestions. Candidate tags are not presented as verified facts. Category fit remains unknown unless there is evidence.
5. **Communication style** — inspect only observable public business copy for a small set of explicit formal/warm/direct signals. Ambiguous or absent samples use a neutral professional style. No personality or psychological profiling.
6. **Ethical persuasion** — assess only evidenced business relevance, frame the real value transparently, reduce uncertainty with truthful limitations, and use an optional low-pressure call to action. No fear, false scarcity, urgency or personality targeting.
7. **Copywriter** — produce an English or Persian draft from verified inputs, adapt the salutation to observable business communication style, avoid unsupported claims and fabricated familiarity, and include only a valid supplied marketplace URL. No guaranteed traffic, sales or results.
8. **Quality/compliance gate** — block if permission basis, suppression status, address syntax, supported language, business relevance, sender identity or jurisdiction review is incomplete. Passing only makes a draft eligible for a human to review; it never sends.

## Precision and confidence rules
- Every sourced contextual claim retains its source URL and observation date.
- Evidence older than 180 days, undated evidence and invalid URLs are excluded from personalization. Contextual claims enter an email only when separately marked approved for personalization.
- Inferred industry tags are explicitly low-confidence suggestions.
- Missing evidence produces a neutral message or a review blocker, never an invented fact.
- Do not infer religion, ethnicity, politics, health, income, personality or other sensitive traits.
- The current rules are deterministic heuristics. They are a safe first implementation, not a substitute for human language/local-market review or future validated model evaluations.

## Orchestration and cost controls
- Each specialist is a small pure function with a bounded input/output contract.
- No network calls, scraping, paid AI inference or background loops are performed by this module.
- Future model-backed analysis must be separately budgeted, evidence-grounded, logged, cached by source version and tested against a human-labelled evaluation set before activation.

## Contact and sending safeguards
- Accept contacts from user-supplied lists, inbound enquiries, or reviewed business-contact sources; do not scrape/harvest personal addresses.
- A public email address alone is not proof of permission to send marketing. Require a recorded permission basis and jurisdiction review before any send eligibility decision.
- Respect opt-outs, bounces and complaints; suppress before drafting and again before any future send.
- Initial release creates analyses and drafts only. It never sends mail automatically.
- Human approval is required for every outbound message.
- No mass-mail defaults, hidden tracking pixels, fabricated urgency or manipulative psychological targeting.

## Admin workflow
The restricted admin console links to `admin/outreach.html`. It supports adding one business contact at a time, storing business-specific evidence, running the specialists, reviewing drafts and quality blockers, recording human approval/rejection, and adding opt-out/bounce/complaint/manual suppressions. The admin key is held only in page memory/input and is not written to local storage. All API routes are admin-key protected. After a draft passes every gate and is individually approved, a separate per-draft Send button can dispatch exactly that message through the configured Gmail bridge. The send endpoint rechecks suppression and permission, limits sends to five per 15-minute window, and locks each draft against duplicate attempts. A network-uncertain attempt is not automatically retried; Gmail must be checked first. No batch-send endpoint exists.

## D1 storage
Apply `migrations/20261224_email_outreach_specialists.sql` once. The migration is additive and creates only `pp_outreach_*` tables. It does not alter marketplace, user, campaign, Gmail bridge or existing Hive tables.

## Release plan
1. Schema and specialist contracts.
2. Deterministic specialist functions and unit tests.
3. Admin-only review API/UI with evidence and source display.
4. Synthetic-contact tests for suppression, jurisdiction and approval gates.
5. Deploy only after test results and owner review. Gmail bridge remains disconnected from automated campaign dispatch.
