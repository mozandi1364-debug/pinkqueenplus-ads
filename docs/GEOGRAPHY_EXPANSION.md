# Geographic hierarchy expansion

This importer uses the public GeoNames export datasets and the existing authenticated Worker endpoint to add real administrative level-2 units and populated places. Each accepted unit gets a corresponding logical geography agent in D1.

## Order

1. Run the workflow with dataset `admin2` first. It creates second-level administrative divisions under the existing ISO first-level subdivisions.
2. Run it with dataset `cities5000`. It imports populated places with population above 5,000 or administrative seats, attaching them to a matching admin2 unit where available, otherwise to their admin1 parent.
3. If the run reports `hasMore: true`, run the same dataset again with `start_row` set to `nextStartRow`.

## One-time repository setup

Add a GitHub Actions repository secret named `HIVE_ADMIN_KEY` containing the existing Worker admin key. Never put this key in source code, workflow YAML, issue comments, or chat messages.

Open Actions → Import verified geographic units → Run workflow. Import admin2 before cities5000. Use a maximum of 30,000 records per run to stay below the D1 Free daily write ceiling; the importer is idempotent and safe to resume by row offset.

## Coverage and limitations

GeoNames is a populated-place gazetteer, not a complete legal register of every municipality, village, district, neighborhood, or street. The `cities5000` file covers larger populated places and administrative seats, not every small village. Neighborhood-level coverage is not globally standardized and is not included in this import. No website is crawled and no publisher is contacted. The agent output remains market-coverage analysis only; it does not infer sensitive traits or publish ads.

Source: GeoNames downloadable data, CC BY 4.0? Check current terms before redistribution. Attribution: GeoNames (https://www.geonames.org/).
