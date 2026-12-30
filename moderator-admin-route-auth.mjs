import { createNamedModeratorSessionAuthenticator } from "./named-moderator-session-auth.mjs";
import { createD1ModeratorSessionStore } from "./moderator-session-d1-store.mjs";

// Exact allow-list for routes that require an individual moderator session with recent MFA.
export function isNamedModeratorRoute(path, method) {
  if (method === "GET") return path === "/api/admin/listings" || path === "/api/admin/reports";
  if (method !== "POST") return false;
  return /^\/api\/admin\/users\/[a-f0-9]+\/(?:suspend|restore)$/.test(path) ||
    /^\/api\/admin\/listings\/[a-f0-9]+\/(?:verify-owner|verify-metrics|approve|reject)$/.test(path) ||
    /^\/api\/admin\/reports\/[a-f0-9]+\/(?:review|dismiss)$/.test(path);
}

// Builds the server-side authorizer used only for sensitive moderation routes.
// Production resolves sessions from D1; tests may inject a resolver without touching production data.
export function createModerationRouteAuthenticator({ db, clock, resolveSession } = {}) {
  const resolver = resolveSession || createD1ModeratorSessionStore(db).resolve;
  return createNamedModeratorSessionAuthenticator({
    resolveSession: tokenHash => resolver(tokenHash),
    ...(clock ? { clock } : {})
  });
}
