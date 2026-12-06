# Measurement Model — Local Brand Growth

## Two independent outcome families

### A. Local visibility signals
These describe observed advertising exposure and distribution coverage, not guaranteed brand recognition.
- Valid impressions by coarse geographic area.
- Estimated unique reach only when the measurement method supports deduplication and its limitations are disclosed.
- Number of active placements/publishers by area.
- Geographic coverage and trend over comparable periods.
- Search/brand-lift signals only when a reliable, permissioned source is integrated.

### B. Observed outcomes
- Landing-page views.
- Outbound link clicks.
- Contact-button clicks.
- Confirmed leads or purchases only when a trustworthy confirmation mechanism exists.

Never merge the two families into one unexplained “growth score”.

## Event definitions
- `impression`: a placement was actually rendered or served under a defined, auditable measurement rule.
- `landing_view`: the advertiser landing page loaded and passed bot/duplicate filters.
- `outbound_click`: a user intentionally activated a tracked destination link.
- `contact_click`: a user activated a contact action. This is not proof that a conversation happened.
- `lead_confirmed`: a lead was confirmed by an integrated and authorized source or explicit advertiser confirmation.
- `purchase_confirmed`: a purchase was confirmed by an authorized source. Do not infer purchase from a click.

## Dashboard rules
- Show date range and comparison baseline.
- Separate raw events from validated counts.
- Distinguish unique reach estimates from total impressions.
- Show geographic precision and source coverage.
- Use “increasing”, “stable” or “insufficient data” only when supported by a minimum sample and comparison method.
- If no events are available, say “measurement is being set up” rather than inventing a positive trend.
- Do not show fabricated example counts in production.
- A local business address or publisher location is not proof of where the ad was seen.

## Early-day customer experience
- Day 0: confirm setup and explain what will be measured.
- Days 1–2: show setup, placement and measurement status; do not promise growth before observations exist.
- Days 3–7: show first validated exposure and interaction signals if sufficient data exists. Otherwise clearly report low data volume.
- Ongoing: recommend one next action based on the strongest observed evidence.

## Privacy and integrity
- Prefer first-party aggregate events and coarse geographic dimensions.
- Avoid raw IP retention, precise geolocation, fingerprinting and unnecessary personal data.
- Respect consent and applicable privacy rules.
- Deduplicate events and filter bots/invalid traffic.
- Keep a provenance trail for each metric: source, calculation version, time window and validation state.
