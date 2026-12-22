import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("public page exposes advertiser and publisher intake", () => {
  for (const id of ["marketplace", "pp-advertiser-form", "pp-publisher-form"]) {
    assert.match(html, new RegExp('id="' + id + '"'));
  }
});

test("both submissions require consent and validate required fields", () => {
  assert.match(html, /m-ad-consent" required/);
  assert.match(html, /p-consent" required/);
  assert.match(html, /reportValidity\(\)/);
});

test("the page is transparent that submissions are not persisted yet", () => {
  assert.match(html, /does not yet upload or store my listing/i);
  assert.match(html, /does not yet publish or store a listing/i);
  assert.match(html, /No data has been uploaded or sent/i);
});

test("the generated request is user-reviewed before Telegram send", () => {
  assert.match(html, /Review and send via Telegram/);
  assert.match(html, /Nothing has been sent/);
  assert.match(html, /encodeURIComponent\(prepared\)/);
});
