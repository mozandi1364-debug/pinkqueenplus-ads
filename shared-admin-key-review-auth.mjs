// Explicitly labels the current shared X-Admin-Key model.
// This identity is attributable only to the shared credential, not an individual.
export function createSharedAdminKeyModeratorAuthenticator(authorizeSharedAdminKey) {
  if (typeof authorizeSharedAdminKey !== "function") throw new TypeError("A server-side admin-key verifier is required.");
  return async function authenticateModerator(request) {
    const allowed = await authorizeSharedAdminKey(request);
    if (allowed !== true) return null;
    return Object.freeze({
      authenticated: true,
      role: "moderator",
      identityType: "shared_admin_key",
      ref: "shared_admin_key"
    });
  };
}
