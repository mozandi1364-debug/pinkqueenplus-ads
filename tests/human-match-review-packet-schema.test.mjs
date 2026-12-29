import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const schema=JSON.parse(await readFile(new URL("../schemas/human-match-review-packet.schema.json",import.meta.url),"utf8"));

test("review packet schema is versioned, bounded, and rejects unspecified fields",()=>{
 assert.equal(schema.properties.schema_version.const,"pinkqueenplus.match-review-packet/1.0");
 assert.equal(schema.additionalProperties,false);
 assert.deepEqual(schema.required,["schema_version","case_id","snapshot_sha256","brief","candidates"]);
 assert.equal(schema.properties.brief.properties.text.maxLength,320);
 assert.equal(schema.properties.candidates.maxItems,500);
 assert.equal(schema.properties.candidates.items.additionalProperties,false);
});

test("review packet contains evidence provenance states without ranking scores",()=>{
 const candidate=schema.properties.candidates.items;
 assert.ok(candidate.required.includes("evidence"));
 assert.equal(candidate.properties.evidence.items.properties.status.enum.includes("independently_verified"),true);
 assert.equal(Object.hasOwn(candidate.properties,"ranking_score"),false);
 assert.equal(Object.hasOwn(candidate.properties,"owner_id"),false);
 assert.equal(Object.hasOwn(candidate.properties,"email"),false);
});

test("declared reach is bounded to interoperable safe integers",()=>{
 const reach=schema.properties.brief.properties.hard_constraints.properties.minimum_declared_reach;
 assert.equal(reach.minimum,0);
 assert.equal(reach.maximum,Number.MAX_SAFE_INTEGER);
});
