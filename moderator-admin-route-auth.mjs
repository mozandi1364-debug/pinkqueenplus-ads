import { createNamedModeratorSessionAuthenticator } from "./named-moderator-session-auth.mjs";
import { createD1ModeratorSessionStore } from "./moderator-session-d1-store.mjs";

// Builds the server-side authorizer used only for sensitive moderation routes.
// Production resolves sessions from D1; tests may inject a resolver without touching production data.
export function createModerationRouteAuthenticator({ db, clock, resolveSession } = {}) {
  const resolver = resolveSession || createD1ModeratorSessionStore(db).resolve;
  return createNamedModeratorSessionAuthenticator({
    resolveSession: tokenHash => resolver(tokenHash),
    ...(clock ? { clock } : {})
  });
}
