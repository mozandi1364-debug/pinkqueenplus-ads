const DEFAULT_API_ORIGIN = "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";

function resolveApiOrigin(env = {}) {
  const configured = typeof env.PP_ADS_API_ORIGIN === "string" ? env.PP_ADS_API_ORIGIN.trim() : "";
  if (!configured) return DEFAULT_API_ORIGIN;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password || parsed.pathname !== "/" || parsed.search || parsed.hash) {
      throw new Error("Invalid PP_ADS_API_ORIGIN");
    }
    return parsed.origin;
  } catch {
    throw new Error("PP_ADS_API_ORIGIN must be an HTTPS origin");
  }
}
const COOKIE_NAME = "__Host-pp_ads_session";
const MODERATOR_COOKIE_NAME = "__Host-pp_admin_session";
const SESSION_MAX_AGE = 7 * 24 * 60 * 60;

function readSessionCookie(header) {
  const part = (header || "").split(";").map(value => value.trim()).find(value => value.startsWith(COOKIE_NAME + "="));
  const token = part ? part.slice(COOKIE_NAME.length + 1) : "";
  return /^[a-f0-9]{64}$/i.test(token) ? token : "";
}

function readModeratorSessionCookie(header) {
  const part = (header || "").split(";").map(value => value.trim()).find(value => value.startsWith(MODERATOR_COOKIE_NAME + "="));
  const token = part ? part.slice(MODERATOR_COOKIE_NAME.length + 1) : "";
  return /^[a-f0-9]{64}$/i.test(token) ? token : "";
}

function securityHeaders(headers) {
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Frame-Options", "DENY");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.delete("Access-Control-Allow-Origin");
  headers.delete("Access-Control-Allow-Credentials");
  headers.set("Vary", "Cookie");
  return headers;
}

export async function onRequest({ request, env = {} }) {
  const url = new URL(request.url);
  if (url.pathname !== "/api" && !url.pathname.startsWith("/api/")) {
    return new Response("Not found", { status: 404 });
  }

  const method = request.method.toUpperCase();
  if (!["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"].includes(method)) {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS" } });
  }

  // Unsafe requests must originate from this exact Pages origin. This is the CSRF boundary
  // for the HttpOnly cookie session; SameSite=Lax is an additional browser-side safeguard.
  if (!["GET", "HEAD"].includes(method)) {
    const origin = request.headers.get("Origin");
    const fetchSite = request.headers.get("Sec-Fetch-Site");
    if (!origin || origin !== url.origin || fetchSite === "cross-site") {
      return new Response(JSON.stringify({ error: "Cross-origin request rejected." }), {
        status: 403,
        headers: securityHeaders(new Headers({ "Content-Type": "application/json; charset=utf-8" }))
      });
    }
  }

  if (method === "OPTIONS") {
    return new Response(null, { status: 204, headers: securityHeaders(new Headers()) });
  }

  let apiOrigin;
  try { apiOrigin = resolveApiOrigin(env); }
  catch {
    return new Response(JSON.stringify({ error: "Marketplace API configuration is invalid." }), {
      status: 503,
      headers: securityHeaders(new Headers({ "Content-Type": "application/json; charset=utf-8" }))
    });
  }
  const upstreamUrl = new URL(url.pathname + url.search, apiOrigin);
  const headers = new Headers(request.headers);
  headers.delete("Cookie");
  // On the Pages deployment, the HttpOnly cookie is the sole browser session credential.
  // Never accept a browser-supplied Authorization header as a fallback here.
  headers.delete("Authorization");
  const sessionToken = readSessionCookie(request.headers.get("Cookie"));
  if (sessionToken) headers.set("Authorization", "Bearer " + sessionToken);
  // Forward the distinct moderator cookie only to protected admin API paths.
  // Never forward the browser's complete Cookie header or expose it to public routes.
  if (url.pathname.startsWith("/api/admin/")) {
    const moderatorToken = readModeratorSessionCookie(request.headers.get("Cookie"));
    if (moderatorToken) headers.set("Cookie", MODERATOR_COOKIE_NAME + "=" + moderatorToken);
  }
  headers.delete("Host");
  headers.delete("Content-Length");
  // The moderator Worker login/logout boundary independently validates this exact origin.
  // Preserve Origin only for those two endpoints; strip it from all other upstream requests.
  const isModeratorAuthEndpoint = url.pathname === "/api/admin/moderator/login" || url.pathname === "/api/admin/moderator/logout";
  if (!isModeratorAuthEndpoint) headers.delete("Origin");
  headers.delete("Sec-Fetch-Site");

  const init = { method, headers, redirect: "manual" };
  if (!["GET", "HEAD"].includes(method)) init.body = await request.arrayBuffer();

  let upstream;
  try {
    upstream = await fetch(upstreamUrl, init);
  } catch {
    return new Response(JSON.stringify({ error: "Marketplace API is temporarily unavailable." }), {
      status: 502,
      headers: securityHeaders(new Headers({ "Content-Type": "application/json; charset=utf-8" }))
    });
  }

  const responseHeaders = securityHeaders(new Headers(upstream.headers));
  if (url.pathname === "/api/admin/moderator/login" && upstream.ok) {
    const data = await upstream.json().catch(() => null);
    if (data && typeof data.token === "string" && /^[a-f0-9]{64}$/i.test(data.token)) {
      responseHeaders.append("Set-Cookie", MODERATOR_COOKIE_NAME + "=" + data.token + "; Max-Age=" + (8 * 60 * 60) + "; Path=/; Secure; HttpOnly; SameSite=Strict");
      delete data.token;
      responseHeaders.delete("Content-Length");
      responseHeaders.delete("Content-Encoding");
      return new Response(JSON.stringify(data), { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
    }
    return new Response(JSON.stringify(data ?? { error: "Invalid moderator authentication response." }), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  }

  if ((url.pathname === "/api/login" || url.pathname === "/api/auth/verify-email" || url.pathname === "/api/auth/mfa/verify") && upstream.ok) {
    const data = await upstream.json().catch(() => null);
    if (data && typeof data.token === "string" && /^[a-f0-9]{64}$/i.test(data.token)) {
      responseHeaders.append("Set-Cookie", COOKIE_NAME + "=" + data.token + "; Max-Age=" + SESSION_MAX_AGE + "; Path=/; Secure; HttpOnly; SameSite=Lax");
      delete data.token;
      responseHeaders.delete("Content-Length");
      responseHeaders.delete("Content-Encoding");
      return new Response(JSON.stringify(data), { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
    }
    return new Response(JSON.stringify(data ?? { error: "Invalid authentication response." }), {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders
    });
  }

  if (url.pathname === "/api/admin/moderator/logout" && upstream.ok) {
    responseHeaders.append("Set-Cookie", MODERATOR_COOKIE_NAME + "=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Strict");
  }

  if (url.pathname === "/api/logout" && upstream.ok) {
    responseHeaders.append("Set-Cookie", COOKIE_NAME + "=; Max-Age=0; Path=/; Secure; HttpOnly; SameSite=Lax");
  }

  return new Response(upstream.body, { status: upstream.status, statusText: upstream.statusText, headers: responseHeaders });
}
