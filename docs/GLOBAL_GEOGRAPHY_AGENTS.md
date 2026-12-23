# Global geographic agents

The Hive geographic registry seeds 249 ISO 3166-1 country/territory units and 5046 ISO 3166-2 first-level subdivision units. Each unit receives a stable logical agent identity (`geo-agent:<geo_id>`). Agents run bounded checks from the shared queue; they are not one million permanently running processes.

## Geographic levels
- Country / territory: seeded from ISO 3166-1.
- First-level state/province/region: seeded from ISO 3166-2; names and local administrative type are preserved as metadata.
- Admin-2, county, district, city/locality and neighborhood: supported by the registry and admin ingestion endpoint, but only instantiated when a verifiable source dataset supplies the actual unit and parent relationship. These boundaries are not globally standardized or complete in ISO 3166-2, so the system does not invent them.

## Agent behavior
Each geographic agent measures listing supply for its area and records coverage limitations. The current marketplace schema stores country and city only; therefore city-level matches can be evaluated where city data exists, while province/admin-2/neighborhood precision is explicitly marked unavailable until listing location fields are extended. No precise user location is collected.

## Sources
- ISO 3166-1 / ISO 3166-2 reference data packaged by [stefangabos/world_countries](https://github.com/stefangabos/world_countries).
- The dataset describes countries/territories and principal subdivisions, not every municipality or neighborhood.

## Operational limits
The scheduler enqueues at most five geographic agents per minute and processes a bounded batch. A complete first pass over all seeded units therefore takes time; dashboard counts must reflect actual persisted records. Later OSM/GeoNames imports must retain source identifiers, source timestamps and parent links.
