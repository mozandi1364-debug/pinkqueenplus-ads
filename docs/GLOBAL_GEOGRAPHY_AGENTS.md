# Global geographic agents

The Hive geographic registry stores real source-backed geographic units and assigns each a stable logical agent identity (geo-agent:<geo_id>). These are bounded logical agents that share the task queue, not tens of thousands of permanently running processes.

## Live D1 snapshot — 24 December 2026

| Level | Active units | Coverage |
|---|---:|---|
| Country / territory | 249 | 249 country codes |
| GeoNames admin1 | 5,659 | 213 countries |
| GeoNames admin2 | 34,927 | 163 countries |
| Populated places | 1,598 | 21 countries |

All 42,433 geographic units were active in this snapshot. No orphan parent references were found; admin1, admin2 and city rows had parent IDs. Country rows naturally have no parent. The 42,433 corresponding logical geography agents were active.

The city count above reflects the existing cities5000 import only. Scheduled incremental imports of cities1000 and cities500 extend this coverage. These are populated-place datasets, not complete village or neighborhood registers.

## Geographic levels and precision

- Country / territory: seeded from country/territory reference data.
- First-level state/province/region: GeoNames admin1 records.
- Admin-2/county/district: GeoNames admin2 records where supplied.
- City/locality: GeoNames populated-place records; parent links use admin2 when available and admin1 fallback otherwise.
- Village and neighborhood: not globally complete or standardized; do not claim coverage where no source-backed unit exists.

The current marketplace listing schema stores country and city. Province/admin2/neighborhood precision remains unavailable for listing matching until the listing schema and moderation workflow collect those fields. No precise user location is collected.

## Agent behavior

Each geographic agent measures approved listing supply for its area and records coverage limitations. Geographic reference data is not marketplace supply: the current D1 marketplace has zero users and zero approved listings. Agents must never fabricate publishers, demand, traffic, or local results.

## Sources

- GeoNames downloadable data: https://www.geonames.org/
- Country and administrative reference datasets retained with their source identifiers and metadata.

## Operational limits

The scheduler enqueues a bounded number of geography agents per run and uses the shared task queue. Queue depth and actual persisted counts must be reported separately. Imports remain idempotent and source-backed.
