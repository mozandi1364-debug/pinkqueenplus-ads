const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-f0-9]{32}$/i;

export async function onRequest(context) {
  const { request, params, env } = context;
  const segments = Array.isArray(params.slug)
    ? params.slug
    : (typeof params.slug === "string" && params.slug ? [params.slug] : []);

  // Keep the directory route on its existing static index page.
  if (segments.length === 0) return context.next();
  if (segments.length !== 1 || !SLUG_PATTERN.test(segments[0])) {
    return new Response("Listing not found.", { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (!["GET", "HEAD"].includes(request.method.toUpperCase())) {
    return new Response("Method not allowed.", { status: 405, headers: { Allow: "GET, HEAD" } });
  }

  const assets = env?.ASSETS;
  if (!assets || typeof assets.fetch !== "function") {
    return new Response("Listing page is temporarily unavailable.", {
      status: 503,
      headers: { "Cache-Control": "no-store", "Retry-After": "60" }
    });
  }

  const target = new URL("/listing/?slug=" + encodeURIComponent(segments[0]), request.url);
  const response = await assets.fetch(target);
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
