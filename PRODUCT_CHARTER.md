# PinkQueenPlus Ads — Product Charter
Version: 1.0
Status: Canonical product direction
Applies to: All product, design, engineering, AI, launch, and growth work.

## Mission
PinkQueenPlus Ads is a genuinely free, simple, globally accessible advertising marketplace. Any advertiser or publisher should be able to introduce a business, website, channel, or advertising opportunity from any country, city, town, village, or region and be discoverable by relevant people worldwide.

## Non-negotiable principles
1. **Free basic participation:** Creating, publishing, discovering, and maintaining a basic advertiser or publisher listing must not require payment. No mandatory subscription, listing fee, commission, wallet, escrow, withdrawal fee, or in-platform payment flow.
2. **Global by default:** Do not restrict participation to selected countries, cities, currencies, languages, or regions. Support local, regional, national, continental, and worldwide targeting.
3. **Simple access:** Make first-time listing fast and understandable. Ask only for essential information initially; make other details optional or progressively completable. Do not require a precise street address, exact coordinates, or a phone number when another contact method is available.
4. **Equal opportunity:** A small business in a village must be able to participate alongside an international company. Do not privilege users because of geography, budget, or company size.
5. **Direct connection:** Let advertisers and publishers contact and negotiate with each other directly. Do not insert a mandatory paid intermediary.
6. **Useful discovery and matching:** Help people find relevant opportunities using category, language, audience, and geographic scope—from nearby to worldwide. Geographic targeting must be flexible, not a barrier to listing.
7. **Honest trust and measurement:** Never fabricate users, listings, customers, impressions, clicks, reviews, verification, or campaign outcomes. Clearly distinguish self-reported data from independently verified data. Never promise traffic, sales, ranking, or guaranteed results.
8. **Real functionality:** A form that only generates a message, a static demo, or a local-only prototype is not a completed marketplace feature. Clearly label prototypes. A production listing flow must have a secure, tested persistence and moderation path before being described as live.
9. **Accessible and resilient:** Prefer mobile-friendly, lightweight, multilingual interfaces and free/open or sustainable infrastructure where practical. Do not make paid third-party AI a requirement for basic marketplace use.
10. **Safety and consent:** Provide reasonable anti-spam, reporting, moderation, and consent controls without making onboarding unnecessarily difficult.

## Product priorities
- First priority: a working, genuinely free advertiser listing flow and publisher opportunity listing flow.
- Second: public discovery with useful filters and local-to-global matching.
- Third: safe direct contact, moderation, transparent status, and basic honest measurements.
- Fourth: Pinky Intelligence should improve matching and campaign planning without blocking ordinary use or inventing results.
- Onboarding should be progressive: minimum viable information first, optional enrichment later.

## Explicit exclusions
- No paywall for basic listings or discovery.
- No mandatory paid plans, commissions, transaction fees, wallet, escrow, or simulated payments.
- No fake engagement, fabricated campaign results, or guaranteed-performance claims.
- No forced exact location disclosure.
- No country or region allowlist as a default product limitation.
- No treating a visual prototype as a live, database-backed service.

## Engineering and change-control rules
- Before starting any task, read this file and check the current product against it.
- If a requested change conflicts with this charter, stop and explain the conflict before implementing it.
- Prefer the smallest practical implementation that advances a real user outcome; avoid unrelated redesigns and speculative features.
- Keep the `3d-hero-reference` branch unchanged unless the owner explicitly authorizes work on it.
- Do not change production infrastructure, production data, secrets, authentication settings, or deploy/publish without explicit authorization.
- Report what was actually changed, what was tested, what remains blocked, and whether a feature is prototype or production-ready. Never claim completion without evidence.

## Definition of success
A person in any region can open the site on a phone, understand it quickly, create a basic advertiser or publisher listing at no cost, be discoverable at the appropriate geographic scope, and contact a relevant counterpart directly—without misleading claims or unnecessary barriers.

---
This charter is the source of truth for product direction. Preserve its principles when updating plans, code, prompts, documentation, and launch materials.
