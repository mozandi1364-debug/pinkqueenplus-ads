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
assert.ok(importer.includes("GEO_MAX_ROWS must be an integer from 1 to 3000"), "Manual import row cap must remain bounded.");
assert.ok(workflow.includes("workflow_dispatch:"), "Geography import must remain manually triggerable.");
assert.ok(workflow.includes("if: github.event_name == 'workflow_dispatch'"), "Import job must run only after manual dispatch.");
assert.ok(!workflow.includes("schedule:"), "Geography import must not have a scheduled trigger.");
assert.ok(!workflow.includes("GEO_AUTO_BATCH:"), "Scheduled automatic batches must not be configured.");
assert.ok(workflow.includes("cancel-in-progress: false"), "Geography imports must not be cancelled mid-batch.");
assert.ok(!/crawl|scrape|outreach|send email/i.test(importer), "Geography import must not crawl or contact businesses.");
console.log("GEONAMES EXPANDED IMPORT SAFEGUARDS: PASS");

const browserSmoke = readFileSync("scripts/browser-quality-smoke.mjs", "utf8");
const browserWorkflow = readFileSync(".github/workflows/browser-quality-smoke.yml", "utf8");
assert.ok(browserSmoke.includes("https://pinkqueenplus-ads-preview.pages.dev/"), "Browser smoke default must use canonical Cloudflare Pages.");
assert.ok(browserWorkflow.includes("SMOKE_URL: https://pinkqueenplus-ads-preview.pages.dev/"), "Browser smoke workflow must use canonical Cloudflare Pages.");
assert.ok(browserWorkflow.includes("persist_evidence:"), "Production evidence persistence must require an explicit manual input.");
assert.ok(browserSmoke.includes('process.env.HIVE_PERSIST_EVIDENCE === "true"'), "Production D1 evidence writes must be opt-in.");
