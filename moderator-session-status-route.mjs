import { createNamedModeratorSessionAuthenticator } from "./named-moderator-session-auth.mjs";
import { createD1ModeratorSessionStore } from "./moderator-session-d1-store.mjs";

export function createModeratorSessionStatusHandler({ db, clock = () => Date.now() }) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A D1 database binding is required.");
  const store = createD1ModeratorSessionStore(db, {
    clock: () => new Date(Number(clock()))
  });
  const authenticate = createNamedModeratorSessionAuthenticator({
    resolveSession: tokenHash => store.resolve(tokenHash),
    clock
  });

  return async function handleModeratorSessionStatus(request) {
    if (request?.method !== "GET") {
      return Response.json({ error: "Method not allowed." }, {
        status: 405,
        headers: { Allow: "GET", "Cache-Control": "no-store" }
      });
    }
    const identity = await authenticate(request);
    if (!identity) {
      return Response.json({ authenticated: false, error: "Moderator authentication required." }, {
        status: 401,
        headers: { "Cache-Control": "no-store" }
      });
    }
    return Response.json({
      authenticated: true,
      role: "moderator",
      identityType: identity.identityType,
      reviewerRef: identity.ref
    }, { status: 200, headers: { "Cache-Control": "no-store" } });
  };
}
