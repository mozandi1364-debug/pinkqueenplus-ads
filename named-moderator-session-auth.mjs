const SESSION_COOKIE = "__Host-pp_admin_session";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const TOKEN_BYTES = 32;

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\\+/g, "-").replace(/\\//g, "_").replace(/=+$/g, "");
}

export async function digestModeratorSessionToken(token, cryptoProvider = globalThis.crypto) {
  if (typeof token !== "string" || !TOKEN_PATTERN.test(token)) throw new TypeError("A valid moderator session token is required.");
  if (!cryptoProvider?.subtle?.digest) throw new TypeError("Web Crypto SHA-256 is required.");
  const bytes = new TextEncoder().encode(token);
  const digest = new Uint8Array(await cryptoProvider.subtle.digest("SHA-256", bytes));
  return Array.from(digest, byte => byte.toString(16).padStart(2, "0")).join("");
}

// Returns the raw cookie token once and a persistence-safe record containing only its SHA-256 verifier.
export async function createModeratorSessionCredential({ cryptoProvider = globalThis.crypto, userId, createdAt, expiresAt, mfaVerifiedAt }) {
  if (!cryptoProvider?.getRandomValues || !cryptoProvider?.subtle?.digest) throw new TypeError("Web Crypto random and digest operations are required.");
  if (typeof userId !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(userId)) throw new TypeError("A valid moderator ID is required.");
  const created = Date.parse(createdAt);
  const expires = Date.parse(expiresAt);
  const mfa = Date.parse(mfaVerifiedAt);
  if (![created, expires, mfa].every(Number.isFinite) || expires <= created || mfa > created) throw new TypeError("Valid session timestamps are required.");
  const random = new Uint8Array(TOKEN_BYTES);
  cryptoProvider.getRandomValues(random);
  const token = base64Url(random);
  const tokenHash = await digestModeratorSessionToken(token, cryptoProvider);
  return Object.freeze({
    cookieToken: token,
    sessionRecord: Object.freeze({ tokenHash, userId, active: true, revokedAt: null, createdAt: new Date(created).toISOString(), expiresAt: new Date(expires).toISOString(), mfaVerifiedAt: new Date(mfa).toISOString() })
  });
}
const MAX_MFA_AGE_MS = 12 * 60 * 60 * 1000;

function parseCookie(header, name) {
  if (typeof header !== "string" || header.length > 8192) return null;
  let matched = null;
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() !== name) continue;
    // Duplicate session-cookie names are ambiguous and must fail closed.
    if (matched !== null) return null;
    const value = part.slice(index + 1).trim();
    if (!TOKEN_PATTERN.test(value)) return null;
    matched = value;
  }
  return matched;
}

function validTime(value) {
  if (typeof value !== "string") return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

// Resolves an opaque HttpOnly cookie through server-owned session and user stores.
// No role, reviewer ID, MFA state or session status is accepted from request JSON.
export function createNamedModeratorSessionAuthenticator({
  resolveSession,
  clock = () => Date.now(),
  maxMfaAgeMs = MAX_MFA_AGE_MS
}) {
  if (typeof resolveSession !== "function") throw new TypeError("A server-side session resolver is required.");
  if (!Number.isSafeInteger(maxMfaAgeMs) || maxMfaAgeMs < 60_000 || maxMfaAgeMs > 24 * 60 * 60 * 1000) {
    throw new TypeError("The MFA freshness window must be between one minute and 24 hours.");
  }

  return async function authenticateModerator(request) {
    if (!request || typeof request.headers?.get !== "function") return null;
    const token = parseCookie(request.headers.get("Cookie"), SESSION_COOKIE);
    if (!token) return null;

    const now = Number(clock());
    if (!Number.isFinite(now)) return null;
    const tokenHash = await digestModeratorSessionToken(token);
    const session = await resolveSession(tokenHash);
    if (!session || session.active !== true || session.revokedAt != null) return null;
    const expiresAt = validTime(session.expiresAt);
    const mfaAt = validTime(session.mfaVerifiedAt);
    if (expiresAt == null || expiresAt <= now || mfaAt == null || mfaAt > now || now - mfaAt > maxMfaAgeMs) return null;

    const user = session.user;
    if (!user || user.active !== true || user.role !== "moderator" ||
        typeof user.id !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(user.id)) return null;

    return Object.freeze({
      authenticated: true,
      role: "moderator",
      identityType: "individual_moderator",
      ref: user.id
    });
  };
}

export const namedModeratorSessionCookiePolicy = Object.freeze({
  name: SESSION_COOKIE,
  httpOnly: true,
  secure: true,
  sameSite: "Strict",
  path: "/",
  maxAgeSeconds: 8 * 60 * 60,
  domain: null
});
