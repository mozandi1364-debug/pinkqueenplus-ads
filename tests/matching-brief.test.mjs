import assert from "node:assert/strict";
import { briefToKeywords, combineBriefKeywords } from "../matching-brief.mjs";

assert.deepEqual(briefToKeywords(""), []);
assert.deepEqual(briefToKeywords("   "), []);
assert.deepEqual(briefToKeywords("technology newsletters in India"), ["technology newsletters in India"]);
const long = briefToKeywords("I need technology publishers in India with English newsletters and founder audiences for a product launch campaign.");
assert.ok(long.length > 1 && long.length <= 8);
assert.ok(long.every(item => item.length > 0 && item.length <= 40));
assert.equal(long.join(" "), "I need technology publishers in India with English newsletters and founder audiences for a product launch campaign.");
assert.ok(briefToKeywords("x".repeat(500)).length <= 8);
assert.ok(briefToKeywords("x".repeat(500)).every(item => item.length <= 40));
assert.deepEqual(briefToKeywords("one two three"), ["one two three"]);
assert.deepEqual(briefToKeywords("technology\n\tnewsletters   in India"), ["technology newsletters in India"]);
assert.deepEqual(combineBriefKeywords("technology publishers in India", "newsletter, founders"), ["technology publishers in India", "newsletter", "founders"]);
assert.equal(combineBriefKeywords("brief", "a,b,c,d,e,f,g,h,i").length, 8);
assert.deepEqual(combineBriefKeywords("technology", "technology, newsletter"), ["technology", "newsletter"]);
console.log("AI CAMPAIGN BRIEF PHRASE BOUNDS: PASS");
