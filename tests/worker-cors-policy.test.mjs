import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("Worker CORS allowlist includes the canonical Pages origin and retains GitHub Pages", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  const match = source.match(/const ALLOWED_ORIGINS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(match, "explicit Worker origin allowlist must exist");
  assert.match(match[1], /"https:\/\/pinkqueenplus-ads-preview\.pages\.dev"/);
  assert.match(match[1], /"https:\/\/mozandi1364-debug\.github\.io"/);
});

test("Worker CORS does not reflect arbitrary request origins", async () => {
  const source = await readFile(new URL("../worker.js", import.meta.url), "utf8");
  assert.match(source, /origin && ALLOWED_ORIGINS\.has\(origin\)/);
  assert.doesNotMatch(source, /Access-Control-Allow-Origin["']?\s*,\s*origin\s*\)\s*;\s*\/\/\s*allow all/i);
});
