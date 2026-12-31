import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { extractPublisherEvidence } from "../outreach/publisher-evidence-extractor.mjs";

const dir = new URL("./fixtures/publisher-evidence/", import.meta.url);
const load = async (name) => readFile(new URL(name, dir), "utf8");
const metadata = {
  sourceUrl: "https://publisher.example.invalid/media-kit",
  homepageUrl: "https://publisher.example.invalid/",
  sourceRelationship: "first_party",
  observedAt: "2026-12-31T20:00:00.000Z"
};

test("homepage is identity-only, never inventory", async () => {
  const result = extractPublisherEvidence({ ...metadata, html: await load("publisher-homepage.html") });
  assert.equal(result.evidenceClass, "publisher_identity_candidate");
  assert.equal(result.status, "candidate_only");
  assert.doesNotMatch(result.excerpt ?? "", /advertis|sponsor/i);
});

test("first-party media kit yields candidate evidence but never approval", async () => {
  const result = extractPublisherEvidence({ ...metadata, html: await load("media-kit-current.html") });
  assert.equal(result.evidenceClass, "advertising_inventory_candidate");
  assert.equal(result.status, "candidate_only");
  assert.match(result.excerpt, /newsletter sponsorship/i);
  assert.equal(result.sourceUrl, metadata.sourceUrl);
  assert.equal(result.observedAt, metadata.observedAt);
  assert.equal("price" in result, false);
});

test("third-party directory cannot qualify as publisher inventory", async () => {
  const result = extractPublisherEvidence({
    ...metadata, sourceRelationship: "third_party",
    html: await load("directory-profile.html")
  });
  assert.equal(result.evidenceClass, "directory_discovery");
  assert.equal(result.status, "candidate_only");
});

test("archived media kit is stale and not current inventory", async () => {
  const result = extractPublisherEvidence({ ...metadata, html: await load("media-kit-stale.html") });
  assert.equal(result.evidenceClass, "stale");
  assert.equal(result.reason, "stale_claim_detected");
});

test("hidden, aria-hidden, template, script, and CSS-hidden claims are ignored", async () => {
  const result = extractPublisherEvidence({ ...metadata, html: await load("hidden-claims.html") });
  assert.equal(result.evidenceClass, "publisher_identity_candidate");
  assert.doesNotMatch(result.excerpt ?? "", /advertis|sponsor|media kit/i);
});

test("malformed markup fails closed", async () => {
  const result = extractPublisherEvidence({ ...metadata, html: await load("malformed-markup.html") });
  assert.equal(result.evidenceClass, "none");
  assert.equal(result.reason, "malformed_html_fail_closed");
});

test("cross-origin first-party assertion fails closed", () => {
  const result = extractPublisherEvidence({
    ...metadata, sourceUrl: "https://third-party.example.invalid/kit",
    html: "<p>Media kit and advertising formats</p>"
  });
  assert.equal(result.evidenceClass, "none");
  assert.equal(result.reason, "first_party_origin_mismatch");
});

test("unknown provenance cannot create publisher or inventory evidence", () => {
  const result = extractPublisherEvidence({
    ...metadata, sourceRelationship: "unknown",
    html: "<!doctype html><html><head></head><body><p>Media kit and newsletter sponsorship</p></body></html>"
  });
  assert.equal(result.evidenceClass, "none");
  assert.equal(result.reason, "first_party_provenance_required");
});

test("invalid URLs and oversized input fail closed", () => {
  const invalid = extractPublisherEvidence({ ...metadata, sourceUrl: "javascript:alert(1)", html: "<p>advertising</p>" });
  assert.equal(invalid.evidenceClass, "none");
  const large = extractPublisherEvidence({ ...metadata, html: "x".repeat(512_001) });
  assert.equal(large.reason, "invalid_or_oversize_html");
});

test("price and rate-bearing text is never emitted as an evidence excerpt", () => {
  const result = extractPublisherEvidence({
    ...metadata,
    html: `<!doctype html><html><head></head><body>
      <p>Advertising formats: newsletter sponsorship and display placements.</p>
      <p>Rate card: EUR 500 per placement.</p>
    </body></html>`
  });
  assert.equal(result.evidenceClass, "advertising_inventory_candidate");
  assert.equal(result.status, "candidate_only");
  assert.match(result.excerpt, /newsletter sponsorship/i);
  assert.doesNotMatch(result.excerpt, /EUR|500|rate card|price/i);
});
