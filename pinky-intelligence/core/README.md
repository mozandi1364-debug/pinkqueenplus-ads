# Deterministic Core

Run tests with Node.js 18 or newer:

```sh
node --test pinky-intelligence/core/engine.test.mjs
```

The core currently provides:
- minimal publisher intake validation;
- deterministic ad normalization;
- explainable publisher matching and ranking;
- validated event aggregation with idempotency deduplication;
- local exposure reporting that explicitly does not claim proven brand awareness;
- exact-plan-version approval validation.

This is a pure, isolated foundation. It does not read or write production data, authenticate users, send messages, publish campaigns, track users, or call an LLM. Matching weights are provisional and must be calibrated using approved pilot outcomes before production use.
