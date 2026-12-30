import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const proxySource = readFileSync(new URL("../functions/api/[[path]].js", import.meta.url), "utf8");
const { onRequest } = await import("data:text/javascript;base64," + Buffer.from(proxySource).toString("base64"));

const origin = "https://pinkqueenplus-ads-preview.pages.dev";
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
  assert.equal(upstreamRequest.url, "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev/api/auth/mfa/verify");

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

  // The separate moderator cookie is forwarded only to protected admin API paths.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ authenticated: true, role: "moderator" }), {
      status: 200,
      headers: { "Content-Type": "application/json" }
    });
  };
  const adminCookie = "__Host-pp_admin_session=" + "A".repeat(43);
  const adminCheck = await onRequest({
    request: new Request(origin + "/api/admin/session", { headers: { Cookie: adminCookie } })
  });
  assert.equal(adminCheck.status, 200);
  assert.equal(upstreamRequest.init.headers.get("Cookie"), adminCookie);
  assert.equal(upstreamRequest.init.headers.get("Authorization"), null);

  // A moderator cookie must not cross into ordinary user API requests.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await onRequest({ request: new Request(origin + "/api/me", { headers: { Cookie: adminCookie } }) });
  assert.equal(upstreamRequest.init.headers.get("Cookie"), null);
  assert.equal(upstreamRequest.init.headers.get("Authorization"), null);

  // Duplicate or malformed moderator cookies fail closed and are never forwarded.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ error: "Authentication required." }), { status: 401 });
  };
  await onRequest({ request: new Request(origin + "/api/admin/session", {
    headers: { Cookie: adminCookie + "; " + adminCookie }
  }) });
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

  // All API proxy outcomes, including local 404/405 branches, must carry the same transport/security headers.
  const missingRoute = await onRequest({ request: new Request(origin + "/not-api") });
  assert.equal(missingRoute.status, 404);
  assert.equal(missingRoute.headers.get("strict-transport-security"), "max-age=31536000");
  assert.equal(missingRoute.headers.get("x-content-type-options"), "nosniff");
  assert.equal(missingRoute.headers.get("x-frame-options"), "DENY");

  const unsupportedMethod = await onRequest({ request: { url: origin + "/api/me", method: "TRACE", headers: new Headers() } });
  assert.equal(unsupportedMethod.status, 405);
  assert.equal(unsupportedMethod.headers.get("strict-transport-security"), "max-age=31536000");
  assert.equal(unsupportedMethod.headers.get("allow"), "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");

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


  // Moderator login and logout must preserve the exact Pages Origin for the
  // Worker's independent CSRF check; the moderator cookie is forwarded only on logout.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ mfaRequired: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const moderatorLogin = await onRequest({
    request: new Request(origin + "/api/admin/moderator/login", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: JSON.stringify({ action: "password", email: "moderator@example.invalid", password: "not-a-real-password" })
    })
  });
  assert.equal(moderatorLogin.status, 200);
  assert.equal(upstreamRequest.init.headers.get("Origin"), origin);
  assert.equal(upstreamRequest.init.headers.get("Cookie"), null);

  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ success: true }), { status: 200, headers: { "Content-Type": "application/json" } });
  };
  const moderatorLogout = await onRequest({
    request: new Request(origin + "/api/admin/moderator/logout", {
      method: "POST",
      headers: { Origin: origin, Cookie: adminCookie }
    })
  });
  assert.equal(moderatorLogout.status, 200);
  assert.equal(upstreamRequest.init.headers.get("Origin"), origin);
  assert.equal(upstreamRequest.init.headers.get("Cookie"), adminCookie);

  // Non-moderator upstream requests still do not receive the browser Origin header.
  globalThis.fetch = async (url, init) => {
    upstreamRequest = { url: String(url), init };
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  await onRequest({
    request: new Request(origin + "/api/listings", {
      method: "POST",
      headers: { Origin: origin, "Content-Type": "application/json" },
      body: "{}"
    })
  });
  assert.equal(upstreamRequest.init.headers.get("Origin"), null);

  console.log("PAGES COOKIE SESSION PROXY: PASS");
} finally {
  globalThis.fetch = originalFetch;
}
