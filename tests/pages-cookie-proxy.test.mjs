import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const proxySource = readFileSync(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");
const { onRequest } = await import("data:text/javascript;base64," + Buffer.from(proxySource).toString("base64"));

const origin = "https://pinkqueenplus-ads-global.pages.dev";
const stagingApiOrigin = "https://pinkqueenplus-ads-staging.mo-zandi1364.workers.dev";
const token = "a".repeat(64);
const originalFetch = globalThis.fetch;

try {
  let upstreamRequest;

  // Successful login must move the token into an HttpOnly host-only cookie,
  // and must never expose the bearer token in the browser-readable JSON.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ token, expiresAt: "future", user: { id: "test-user" } }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  };
  const login = await onRequest({
    request: new Request(origin + "/api/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ email: "test@example.invalid", password: "not-a-real-password" })
    })
  });
  const loginBody = await login.json();
  const setCookie = login.headers.get("set-cookie") || "";
  assert.equal(login.status, 200);
  assert.equal(loginBody.token, undefined);
  assert.match(setCookie, /__Host-pp_ads_session=/);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /Secure/);
  assert.match(setCookie, /SameSite=Lax/);
  assert.match(setCookie, /Path=\//);
  assert.doesNotMatch(JSON.stringify(loginBody), new RegExp(token));
  assert.equal(upstreamRequest.init.headers.get("Authorization"), null);

  // A completed MFA challenge must be converted to the same HttpOnly session cookie.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ token, expiresAt: "future", user: { id: "test-user" } }), {
      status: 200,
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
    });
  };
  const mfaVerify = await onRequest({
    env: { PP_ADS_API_ORIGIN: stagingApiOrigin },
    request: new Request(origin + "/api/auth/mfa/verify", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ challenge: "c".repeat(64), code: "123456" })
    })
  });
  const mfaBody = await mfaVerify.json();
  assert.equal(mfaVerify.status, 200);
  assert.equal(mfaBody.token, undefined);
  assert.match(mfaVerify.headers.get("set-cookie") || "", /__Host-pp_ads_session=/);
  assert.match(mfaVerify.headers.get("set-cookie") || "", /HttpOnly/);
  assert.doesNotMatch(JSON.stringify(mfaBody), new RegExp(token));
  assert.equal(upstreamRequest.url, stagingApiOrigin + "/api/auth/mfa/verify");

  // Without an environment override, production retains its established API origin.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await onRequest({ request: new Request(origin + "/api/health") });
  assert.equal(upstreamRequest.url, "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/health");

  // Invalid or non-HTTPS API origins fail closed without contacting an upstream.
  let invalidOriginReachedUpstream = false;
  globalThis.fetch = async () => { invalidOriginReachedUpstream = true; return new Response("unexpected"); };
  const invalidOrigin = await onRequest({
    env: { PP_ADS_API_ORIGIN: "http://attacker.example" },
    request: new Request(origin + "/api/health")
  });
  assert.equal(invalidOrigin.status, 503);
  assert.equal(invalidOriginReachedUpstream, false);

  // The proxy must ignore a browser-supplied Authorization header and derive
  // the upstream bearer credential only from the HttpOnly cookie.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ user: { id: "test-user" } }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  const me = await onRequest({
    request: new Request(origin + "/api/me", {
      headers: {
        Cookie: "__Host-pp_ads_session=" + token,
        Authorization: "Bearer " + "b".repeat(64)
      }
    })
  });
  assert.equal(me.status, 200);
  assert.equal(upstreamRequest.init.headers.get("Authorization"), "Bearer " + token);
  assert.equal(upstreamRequest.init.headers.get("Cookie"), null);

  // Unsafe cross-origin requests must be rejected before reaching the Worker.
  let reachedUpstream = false;
  globalThis.fetch = async () => { reachedUpstream = true; return new Response("unexpected"); };
  const csrf = await onRequest({
    request: new Request(origin + "/api/listings", {
      method: "POST",
      headers: { Origin: "https://attacker.example", "Content-Type": "application/json" },
      body: "{}"
    })
  });
  assert.equal(csrf.status, 403);
  assert.equal(reachedUpstream, false);

  // Logout must clear the cookie only after the upstream session is revoked.
  globalThis.fetch = async () => new Response(JSON.stringify({ success: true }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
  const logout = await onRequest({
    request: new Request(origin + "/api/logout", {
      method: "POST",
      headers: { Origin: origin, Cookie: "__Host-pp_ads_session=" + token }
    })
  });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie") || "", /Max-Age=0/);

  console.log("PAGES COOKIE SESSION PROXY: PASS");
} finally {
  globalThis.fetch = originalFetch;
}
