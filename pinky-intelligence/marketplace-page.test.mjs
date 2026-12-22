import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// The actual Pinky Intelligence browser prototype lives in this directory.
// The repository-root index.html is the separate public 3D marketplace homepage.
const html = await readFile(new URL("./index.html", import.meta.url), "utf8");

test("Pinky Intelligence prototype exposes the campaign planning form", () => {
  assert.match(html, /id="campaign-form"/);
  assert.match(html, /id="output"/);
  assert.match(html, /Generate campaign plan/);
});

test("prototype loads the deterministic planner and local sample fixture", () => {
  assert.match(html, /import\s*\{\s*buildCampaignPlan\s*\}\s*from\s*["']\.\/planner\.mjs["']/);
  assert.match(html, /fetch\(["']\.\/fixtures\/local-pilot\.json["']\)/);
  assert.match(html, /buildCampaignPlan\(/);
});

test("prototype is transparent that it uses synthetic data and does not publish", () => {
  assert.match(html, /synthetic sample data only/i);
  assert.match(html, /does not contact publishers, store submissions or publish ads/i);
  assert.match(html, /Human review is required/i);
  assert.match(html, /Sample publisher records are synthetic/i);
});
