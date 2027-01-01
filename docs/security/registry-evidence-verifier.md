# Official registry evidence verifier: trust boundary

The offline verifier in `outreach/publisher-registry-evidence-verifier.mjs` is a prototype fetch-and-compare boundary. It accepts a trusted server-configured registry source descriptor, a source-specific parser, and a candidate record. It does not accept the registry source policy or parser from a browser/client.

It enforces:
- HTTPS and an exact configured registry origin plus path prefix;
- no redirects, a bounded request timeout, and a streaming response-size limit;
- JSON content type and valid UTF-8/JSON;
- exact normalized registration identifier and legal-entity name;
- an active registry status and a record update no older than 90 days;
- an official-record website-domain relationship to the publisher hostname.

A positive result is only `official_record_match_pending_human_review`. It always sets `eligibleForInventoryApproval: false`. It does not establish signatory authority, consent to advertising, actual inventory, audience metrics, or a free partnership.

No real country registry adapter or allowlist is included. A real adapter must be built only after confirming that the official registry publishes the required fields through a free, stable, permitted interface. If the registry does not publish a domain-to-entity relationship, the verifier must fail closed; it must not infer ownership from directories, media kits, or user assertions.

This prototype is not wired into publisher discovery, a Worker route, D1, KV, or production. Tests use injected fake fetch responses only. No real registry is queried.
