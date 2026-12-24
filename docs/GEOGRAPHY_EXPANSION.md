# Geographic hierarchy expansion

This importer uses public GeoNames export datasets and the existing authenticated Worker endpoint to add real administrative divisions and populated places. Each accepted unit gets a corresponding logical geography agent in D1. Imports are additive and idempotent; they do not create publisher listings or contact businesses.

## Import order

1. Run admin2 first. It creates second-level administrative divisions under existing GeoNames admin1 subdivisions.
2. Run cities5000 to import larger populated places and administrative seats.
3. Run cities1000 to extend coverage to places with population above 1,000.
4. Run cities500 to extend coverage to places with population above 500.
5. For a manual run that reports hasMore=true, resume with start_row=nextStartRow. Scheduled runs select one bounded row window per dataset per day.

The place datasets overlap. Stable GeoNames IDs and INSERT OR IGNORE make repeated imports safe. The importer attaches a city to its admin2 parent when available and falls back to the known admin1 parent when the admin2 parent cannot be resolved.

## Operational limits

- Each run imports at most 3,000 source rows; scheduled place imports use 1,000 rows per dataset.
- D1 writes are batched and bounded. Do not raise the per-run limit without checking the current Free-plan daily write budget.
- Every imported unit retains its source name and GeoNames identifier.
- The system records geographic coverage; it does not infer demand, invent locations, crawl websites, contact publishers, or publish ads.
- The cities500 dataset still does not represent every village or neighborhood. GeoNames populated places are not a complete legal register of every municipality or settlement.
- Neighborhood-level coverage is not globally standardized and is not included in these imports.

## Source and attribution

GeoNames downloadable data: https://www.geonames.org/
Check the current GeoNames license and attribution terms before redistribution.
