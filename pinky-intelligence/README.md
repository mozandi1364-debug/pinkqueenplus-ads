# Pinky Intelligence — MVP Foundation

Status: **design and contract foundation only**. This directory is isolated on branch `pinky-intelligence-foundation`; it is not connected to the public site, production Worker, or any database.

## Product objective
Help advertisers understand two separate outcomes:
1. **Local brand visibility signals** — measured exposure and geographic coverage, explicitly not a claim that public awareness has been proven.
2. **Observed advertising outcomes** — valid impressions, landing-page visits, outbound clicks, and other consented/verified interactions.

Publisher onboarding is intentionally short: display/business name, channel type, public channel URL, country/city, and category. Audience language, reach, pricing, and evidence are progressive optional fields.

## Non-negotiable safeguards
- Human approval is required before any campaign execution or external publishing.
- Never fabricate impressions, clicks, audience, geographic exposure, growth, or customer outcomes.
- Keep self-reported publisher metrics distinct from independently verified metrics.
- Do not infer ad exposure location from publisher headquarters or advertiser address.
- Do not expose proprietary matching weights or optimization implementation; show understandable reasons and truthful evidence.
- Use only coarse location needed for matching and reporting; avoid storing precise home addresses.
- All campaign plans are versioned; approvals bind to a specific plan version.
- AI/LLM is optional. Deterministic analysis and reporting must remain functional if the model service is unavailable.
- No payment, wallet, commission, escrow, or automatic messaging functionality is included in this MVP.

## MVP sequence
1. Read-only verification of current Worker, auth, database, API and real ad/publisher records.
2. Define and review database migration against the actual existing database.
3. Implement short publisher intake and advertiser ad intake using existing auth.
4. Implement deterministic local matching and explainable campaign drafts.
5. Implement consent-aware event measurement and the two-outcome dashboard.
6. Add self-hosted LLM assistance behind strict structured-output validation.
7. Test with synthetic fixtures, then explicitly approved real pilot data.

## Files
- `data-model.sql`: proposed SQLite/D1-compatible schema draft; **not applied**.
- `api-contract.md`: proposed API boundaries and authorization rules.
- `measurement-model.md`: event definitions, metric semantics and dashboard rules.

## Current blockers
The GitHub repository's public `main` branch is a static HTML showcase, and the 3D reference branch is separate. No Cloudflare account/database credentials or Worker management connector were available during this session. Therefore no backend, auth or production data has been assumed or modified.

## Protected assets
Do not merge this branch into `main` without review. Do not edit, rebase, merge, or otherwise modify `3d-hero-reference`. Do not deploy from this branch.
