import test from "node:test";
import assert from "node:assert/strict";
import { onRequest } from "../functions/listing/[[slug]].js";

const validSlug = "independent-publisher-" + "a".repeat(32);

test("listing detail slug rewrites to the existing static detail shell", async () => {
  let requested;
  const response = await onRequest({
    request: new Request("https://example.pages.dev/listing/" + validSlug + "/"),
    params: { slug: [validSlug] },
    env: { ASSETS: { fetch: async input => {
      requested = new URL(input);
      return new Response("<!doctype html><title>Listing shell</title>", {
        status: 200,
        headers: { "Content-Type": "text/html" }
      });
    } } },
    next: async () => new Response("next")
  });
  assert.equal(response.status, 200);
  assert.equal(requested.pathname, "/listing/");
  assert.equal(requested.searchParams.get("slug"), validSlug);
  assert.equal(response.headers.get("cache-control"), "no-store");
});

test("listing directory falls through to its existing static index", async () => {
  let called = false;
  const response = await onRequest({
    request: new Request("https://example.pages.dev/listing/"),
    params: { slug: [] },
    env: {},
    next: async () => { called = true; return new Response("directory"); }
  });
  assert.equal(called, true);
  assert.equal(await response.text(), "directory");
});

test("malformed and nested listing paths fail closed without fetching assets", async () => {
  let assetFetches = 0;
  const context = {
    request: new Request("https://example.pages.dev/listing/not-a-real-id/"),
    params: { slug: ["not-a-real-id"] },
    env: { ASSETS: { fetch: async () => { assetFetches++; return new Response("unexpected"); } } },
    next: async () => new Response("unexpected")
  };
  const bad = await onRequest(context);
  assert.equal(bad.status, 404);
  assert.equal(assetFetches, 0);
  context.params.slug = ["one", "two"];
  const nested = await onRequest(context);
  assert.equal(nested.status, 404);
  assert.equal(assetFetches, 0);
});

test("listing detail route rejects writes", async () => {
  const response = await onRequest({
    request: new Request("https://example.pages.dev/listing/" + validSlug + "/", { method: "POST" }),
    params: { slug: [validSlug] },
    env: { ASSETS: { fetch: async () => new Response("unexpected") } },
    next: async () => new Response("unexpected")
  });
  assert.equal(response.status, 405);
  assert.equal(response.headers.get("allow"), "GET, HEAD");
});
