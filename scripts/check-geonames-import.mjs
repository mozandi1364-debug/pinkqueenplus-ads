import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const importer = readFileSync("scripts/import-geonames.mjs", "utf8");
const worker = readFileSync("worker.js", "utf8");
const workflow = readFileSync(".github/workflows/geography-import.yml", "utf8");
for (const dataset of ["admin1", "admin2", "cities5000", "cities1000", "cities500"]) {
  assert.ok(importer.includes('"' + dataset + '"'), "Importer does not allow " + dataset);
  assert.ok(workflow.includes(dataset), "Workflow does not provision " + dataset);
}
assert.ok(importer.includes("data/${DATASET}.txt"), "City dataset must resolve to its exact GeoNames filename.");
assert.ok(importer.includes('DATASET === "admin2"'), "Admin2 parent import must remain supported.");
assert.ok(importer.includes("parentName:parentName ||") && worker.includes("uniqueNameMatch(admin1Parents,item.parentName)"), "City/admin1 fallback must remain available.");
assert.ok(importer.includes("GEO_MAX_ROWS must be an integer from 1 to 3000"), "Per-run row cap must remain bounded.");
assert.ok(importer.includes('const AUTO_BATCH = process.env.GEO_AUTO_BATCH === "1"'), "Scheduled imports must remain resumable and bounded.");
assert.ok(workflow.includes("GEO_DATASET: cities1000") && workflow.includes("GEO_DATASET: cities500"), "Both expanded place datasets must be scheduled.");
assert.ok(workflow.includes('GEO_MAX_ROWS: "1000"'), "Scheduled place imports must remain capped at 1,000 rows.");
assert.ok(workflow.includes("cancel-in-progress: false"), "Geography imports must not be cancelled mid-batch.");
assert.ok(!/crawl|scrape|outreach|send email/i.test(importer), "Geography import must not crawl or contact businesses.");
console.log("GEONAMES EXPANDED IMPORT SAFEGUARDS: PASS");
