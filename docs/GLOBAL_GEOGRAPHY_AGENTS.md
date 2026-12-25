# Global geographic agents

The Hive geographic registry stores source-backed geographic units and assigns each a stable logical agent identity (`geo-agent:<geo_id>`). These are bounded logical agents that share the task queue, not permanently running model instances.

## Live D1 snapshot — 25 December 2026

| Level | Active units |
|---|---:|
| Country / territory | 249 |
| GeoNames admin1 | 5,659 |
| GeoNames admin2 | 34,927 |
| Populated places | 4,015 |
| **Total** | **44,850** |

All 44,850 geographic units and corresponding logical agents were active in this snapshot. A parent-integrity query returned zero orphaned parent references. Country rows naturally have no parent.

The populated-place count reflects incremental cities5000 / cities1000 / cities500 imports. These are populated-place datasets, not complete village or neighborhood registers.

## Geographic levels and precision

- Country / territory: seeded from country/territory reference data.
- First-level state/province/region: GeoNames admin1 records.
- Admin-2/county/district: GeoNames admin2 records where supplied.
- City/locality: GeoNames populated-place records; parent links use admin2 when available and admin1 fallback otherwise.
- Village and neighborhood: not globally complete or standardized; do not claim coverage where no source-backed unit exists.

The current marketplace listing schema stores country and city. Province/admin2/neighborhood precision remains unavailable for listing matching until the listing schema and moderation workflow collect those fields. No precise user location is collected.

## Agent behavior

Each geographic agent measures approved listing supply for its area and records coverage limitations. Geographic reference data is not marketplace supply: the current D1 marketplace has zero users and zero approved listings. Agents must never fabricate publishers, demand, traffic or local results.

## Scheduler and limits

The Worker Cron Trigger runs every 30 minutes and processes bounded work. Queue depth and actual persisted counts are reported separately. Imports remain idempotent and source-backed.

## Sources

- GeoNames downloadable data: https://www.geonames.org/
- Country and administrative reference datasets retained with their source identifiers and metadata.
