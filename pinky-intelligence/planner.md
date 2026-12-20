# Pinky Intelligence — campaign planner

This module adds deterministic campaign planning and event-quality checks on top of the pure matching core.

## Run tests

```sh
node --test pinky-intelligence/core/engine.test.mjs pinky-intelligence/planner.test.mjs
```

## Plan generation

`buildCampaignPlan({ advertisement, publishers, scopeLevel, planVersion })` creates an explainable, ranked proposal. Scope is one of neighborhood, city, region, province, country, continent or global. The current matcher uses the publisher's declared location and category; this is a relevance filter, not evidence that an ad was actually seen in that location.

Every plan is marked `approvalRequired: true` and `executionEnabled: false`. It never contacts publishers, publishes ads, spends money or triggers external actions.

## Measurement

`validateMeasurementEvent` rejects malformed event records and explicitly disallows raw IP addresses, precise coordinates and device fingerprints. `buildCampaignSummary` reports validated event counts separately from unvalidated events and never labels impressions as proven brand awareness.

## Limits

- Matching weights remain provisional until calibrated on an explicitly approved pilot.
- Publisher data must be sourced from authenticated, authorized records before use.
- Event validation here is input validation, not a complete bot-detection or consent-management system.
- This module is not connected to production auth, database or Cloudflare Worker.
