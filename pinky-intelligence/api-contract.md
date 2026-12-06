# Pinky Intelligence — API Contract Draft

Status: proposal only. These routes must not be implemented until the existing Worker, authentication provider, database and authorization model have been inspected.

## Security boundary
- Derive the user identity from a verified server-side session/token. Never accept a client-supplied user ID as proof of ownership.
- Every advertiser resource is scoped to its owner; every publisher resource is scoped to its owner or authorized moderator.
- Admin/moderator actions require explicit role checks and audit events.
- Apply request-size limits, schema validation, rate limits, CSRF/origin protections where applicable, and safe URL validation.
- Never send campaign messages, publish externally, or activate placements without approval for the exact plan version.
- Use idempotency keys for event ingestion and campaign state transitions.
- Keep secrets out of client bundles, logs, repository files and API responses.

## Proposed endpoints

### Publisher
- `POST /api/v1/publishers` — create minimal publisher profile and first channel.
- `GET /api/v1/publishers/me` — read own profile.
- `PATCH /api/v1/publishers/me` — update own profile.
- `POST /api/v1/publishers/me/channels` — add a channel.
- `POST /api/v1/publishers/me/channels/:id/evidence` — submit optional metric evidence.

Minimal intake fields: display_name, channel_type, public_url, country_code, city_name, category. Additional audience and pricing fields are progressive, optional additions.

### Advertiser and advertisements
- `POST /api/v1/advertisements` — create draft advertisement.
- `GET /api/v1/advertisements/:id` — read owned advertisement.
- `PATCH /api/v1/advertisements/:id` — update owned draft or permitted active fields.

### Intelligence
- `POST /api/v1/advertisements/:id/analyze` — run deterministic extraction and classification; LLM enrichment is optional.
- `POST /api/v1/campaigns` — create campaign draft for an owned ad.
- `POST /api/v1/campaigns/:id/plan` — generate a versioned plan and publisher matches.
- `GET /api/v1/campaigns/:id` — read owned campaign and plan history.
- `POST /api/v1/campaigns/:id/approval` — approve/reject/request changes for one exact plan version.
- `POST /api/v1/campaigns/:id/execute` — disabled in MVP until a separately reviewed execution adapter exists; must verify current approval and plan version.

### Measurement
- `POST /api/v1/events` — ingest allowed first-party measurement events with validation and deduplication.
- `GET /api/v1/campaigns/:id/metrics` — return validated metrics with date range, geographic granularity and source coverage.
- `GET /api/v1/campaigns/:id/visibility` — return local exposure and coverage signals with confidence and limitations.

## Standard response envelope
```json
{
  "data": {},
  "meta": {
    "request_id": "opaque-id",
    "generated_at": "ISO-8601",
    "source_coverage": 0.0
  },
  "error": null
}
```

## Plan approval invariant
An approval references `campaign_id` and immutable `plan_version_id`. Any plan edit creates a new version and invalidates the previous approval for execution purposes. A generic campaign-level boolean such as `approved=true` is insufficient.

## Visibility and performance semantics
- Label measured impressions, landing views and clicks as observed metrics.
- Label inferred awareness/visibility as an estimate or signal, never as proven public recognition.
- Expose metric source, period, geographic precision, validation status and coverage.
- Suppress or aggregate low-volume geographic cells to reduce re-identification risk.
