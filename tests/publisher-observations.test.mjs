import test from "node:test";
import assert from "node:assert/strict";
import { buildPublisherObservationRows } from "../scripts/publisher-observations.mjs";

test("maps probe signals to human-review-only page observations", () => {
  const rows = buildPublisherObservationRows([{
    domain: "www.example.com",
    observedAt: "2026-12-29T12:00:00.000Z",
    robotsStatus: "fetched",
    pages: [
      { path: "/", status: "fetched", httpStatus: 200, title: "Example", description: "Publisher", signals: ["advertising_language"], adLinks: [] },
      { path: "/about", status: "fetched", httpStatus: 200, title: "About", signals: [], adLinks: [] },
      { path: "/private", status: "blocked", reason: "robots_disallow" }
    ]
  }]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows.map(row => row.evidence_type), ["advertising_language", "no_signal", "inconclusive"]);
  assert.ok(rows.every(row => row.review_status === "needs_human_review"));
  assert.equal(rows[0].normalized_host, "example.com");
  assert.equal(rows[0].evidence_excerpt, null);
});

test("rejects cross-origin, insecure, credentialed and malformed page URLs", () => {
  const rows = buildPublisherObservationRows([{
    domain: "example.com",
    observedAt: "2026-12-29T12:00:00Z",
    robotsStatus: "fetched",
    pages: [
      { path: "/", status: "fetched", finalUrl: "https://evil.example/steal", signals: ["advertising_language"] },
      { path: "/x", status: "fetched", finalUrl: "http://example.com/x", signals: ["advertising_language"] },
      { path: "/y", status: "fetched", finalUrl: "https://user:pass@example.com/y", signals: ["advertising_language"] },
      { path: "/ok", status: "fetched", signals: ["advertising_language"] }
    ]
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].page_url, "https://example.com/ok");
});

test("strips query strings and fragments and deduplicates normalized page URLs", () => {
  const rows = buildPublisherObservationRows([{
    domain: "example.com", observedAt: "2026-12-29T12:00:00Z", robotsStatus: "fetched",
    pages: [
      { path: "/advertise?email=owner%40example.com&token=secret#contact", status: "fetched", signals: ["advertising_language"] },
      { path: "/advertise?campaign=another", status: "fetched", signals: ["advertising_language"] }
    ]
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].page_url, "https://example.com/advertise");
  assert.equal(rows[0].page_url.includes("email=") || rows[0].page_url.includes("token=") || rows[0].page_url.includes("#"), false);
  assert.equal(rows[0].observation_id.endsWith(":/advertise"), true);
});

test("redacts email addresses and phone-like strings from public metadata", () => {\n  const rows = buildPublisherObservationRows([{\n    domain: "example.com", observedAt: "2026-12-29T12:00:00Z", robotsStatus: "fetched",\n    pages: [{ path: "/advertise", status: "fetched", title: "Contact sales@example.com", description: "Call +1 (212) 555-0199 for details", signals: ["advertising_language"] }]\n  }]);\n  assert.equal(rows.length, 1);\n  assert.equal(rows[0].page_title, "Contact [redacted]");\n  assert.equal(rows[0].page_description, "Call [redacted] for details");\n});\n\ntest("bounds domains and rows and skips invalid timestamps and hosts", () => {
  const pages = Array.from({ length: 5 }, (_, i) => ({ path: "/p" + i, status: "fetched", signals: [] }));
  const rows = buildPublisherObservationRows([
    { domain: "example.com", observedAt: "2026-12-29T12:00:00Z", pages },
    { domain: "not a host", observedAt: "2026-12-29T12:00:00Z", pages },
    { domain: "other.example", observedAt: "not-a-date", pages }
  ], { maxDomains: 3, maxRows: 2 });
  assert.equal(rows.length, 2);
  assert.throws(() => buildPublisherObservationRows(Array(3).fill({}), { maxDomains: 2 }), /domain limit/);
});

test("never copies contact-like fields or upgrades a signal to verified inventory", () => {
  const rows = buildPublisherObservationRows([{
    domain: "example.com",
    observedAt: "2026-12-29T12:00:00Z",
    robotsStatus: "fetched",
    email: "owner@example.com",
    phone: "+100000000",
    pages: [{ path: "/advertise", status: "fetched", signals: ["advertising_language"], email: "sales@example.com" }]
  }]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].review_status, "needs_human_review");
  assert.equal("email" in rows[0], false);
  assert.equal("phone" in rows[0], false);
  assert.equal("listing_id" in rows[0], false);
});
