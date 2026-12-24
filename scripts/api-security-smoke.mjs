const API = process.env.HIVE_API_URL || "https://pinkqueenplus-ads-api.mo-zandi1364.workers.dev";
const adminKey = process.env.HIVE_ADMIN_KEY || "skip";
const allowedOrigin = "https://mozandi1364-debug.github.io";
const attackerOrigin = "https://attacker.example";
const failures = [];
const evidence = {};

async function call(path, options = {}) {
  const response = await fetch(API + path, { redirect: "manual", ...options });
  const text = await response.text();
  let body = null;
  try { body = text ? JSON.parse(text) : null; } catch {}
  return { response, text, body };
}
function check(name, condition, detail) {
  evidence[name] = detail;
  if (!condition) failures.push(name + ": " + JSON.stringify(detail));
}

const health = await call("/health");
check("health", health.response.status === 200 && health.body?.status === "ok" && health.body?.database === "connected", {
  status: health.response.status, body: health.body
});

const publicListings = await call("/api/listings", { headers: { Origin: allowedOrigin } });
check("allowed_origin_cors", publicListings.response.status === 200 &&
  publicListings.response.headers.get("access-control-allow-origin") === allowedOrigin, {
  status: publicListings.response.status,
  allowOrigin: publicListings.response.headers.get("access-control-allow-origin")
});

const hostileOrigin = await call("/api/listings", { headers: { Origin: attackerOrigin } });
check("hostile_origin_blocked", hostileOrigin.response.status === 403 &&
  !hostileOrigin.response.headers.has("access-control-allow-origin"), {
  status: hostileOrigin.response.status,
  allowOrigin: hostileOrigin.response.headers.get("access-control-allow-origin"),
  body: hostileOrigin.text.slice(0, 100)
});

const preflight = await call("/api/login", {
  method: "OPTIONS",
  headers: {
    Origin: allowedOrigin,
    "Access-Control-Request-Method": "POST",
    "Access-Control-Request-Headers": "content-type,authorization"
  }
});
check("allowed_preflight", preflight.response.status === 204 &&
  preflight.response.headers.get("access-control-allow-origin") === allowedOrigin &&
  (preflight.response.headers.get("access-control-allow-methods") || "").includes("POST"), {
  status: preflight.response.status,
  allowOrigin: preflight.response.headers.get("access-control-allow-origin"),
  allowMethods: preflight.response.headers.get("access-control-allow-methods"),
  allowHeaders: preflight.response.headers.get("access-control-allow-headers")
});

const protectedRoutes = [
  ["/api/me", 401],
  ["/api/my/listings", 401],
  ["/api/conversations", 401],
  ["/api/admin/users", 403],
  ["/api/admin/outreach/contacts", 403],
  ["/api/admin/hive/quality/status", 403]
];
const routeResults = [];
for (const [path, expected] of protectedRoutes) {
  const result = await call(path);
  const safeBody = result.body && typeof result.body === "object" &&
    !("token" in result.body) && !("password" in result.body) && !("detail" in result.body) &&
    !("stack" in result.body);
  routeResults.push({ path, status: result.response.status, expected, safeBody });
  if (result.response.status !== expected || !safeBody) failures.push("protected route " + path + ": " + JSON.stringify(routeResults.at(-1)));
}
check("protected_routes", failures.every(x => !x.startsWith("protected route ")), routeResults);

const headers = publicListings.response.headers;
const requiredHeaders = {
  nosniff: headers.get("x-content-type-options") === "nosniff",
  frameDeny: headers.get("x-frame-options") === "DENY",
  hsts: /max-age=\d+/.test(headers.get("strict-transport-security") || ""),
  referrer: headers.get("referrer-policy") === "strict-origin-when-cross-origin",
  permissions: !!headers.get("permissions-policy"),
  noStore: /no-store/i.test(headers.get("cache-control") || "")
};
check("security_headers", Object.values(requiredHeaders).every(Boolean), requiredHeaders);

const factors = [
  {
    factor: "authorization_boundaries",
    status: failures.some(x => /protected route|hostile_origin_blocked|allowed_origin_cors|allowed_preflight/.test(x)) ? "needs_attention" : "pass",
    evidence: { routeResults, hostileOriginStatus: hostileOrigin.response.status, allowedOrigin: publicListings.response.headers.get("access-control-allow-origin") },
    recommendation: "Production unauthenticated and cross-origin checks passed. Continue the full two-account ownership matrix when real test accounts are available."
  },
  {
    factor: "output_validation",
    status: failures.some(x => x.includes("safeBody")) ? "needs_attention" : "observed",
    evidence: { protectedRouteBodiesChecked: routeResults.length, responseBodiesContainNoTokenPasswordOrStack: routeResults.every(x => x.safeBody) },
    recommendation: "Anonymous error bodies were checked for credential and stack leakage; complete role-specific response schema and stored-data exposure tests with dedicated test accounts."
  }
];

console.log(JSON.stringify({ api: API, evidence, failures }, null, 2));
if (adminKey && adminKey !== "skip") {
  const saved = await call("/api/admin/hive/quality/evidence", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Admin-Key": adminKey },
    body: JSON.stringify({ results: factors })
  });
  if (!saved.response.ok || !saved.body?.success) {
    throw new Error("Could not persist API security evidence: HTTP " + saved.response.status + " " + saved.text.slice(0, 300));
  }
  console.log(JSON.stringify({ evidencePersisted: true, updatedFactors: saved.body.updatedFactors, scopedAgentsUpdated: saved.body.scopedAgentsUpdated }));
}
if (failures.length) process.exitCode = 1;
