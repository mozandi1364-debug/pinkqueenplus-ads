import { namedModeratorSessionCookiePolicy } from "./named-moderator-session-auth.mjs";

const EMAIL_PATTERN = /^\S+@\S+\.\S+$/;
const CHALLENGE_PATTERN = /^[a-f0-9]{64}$/i;
const MFA_CODE_PATTERN = /^(?:\d{6}|[A-F0-9]{16})$/i;

function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      ...headers
    }
  });
}

function cookie(token, maxAge) {
  return `${namedModeratorSessionCookiePolicy.name}=${token}; Max-Age=${maxAge}; Path=/; Secure; HttpOnly; SameSite=Strict`;
}

function validModerator(user) {
  return !!user &&
    user.active === true &&
    user.emailVerified === true &&
    user.moderatorGrantActive === true &&
    user.mfaEnrolled === true &&
    typeof user.id === "string" &&
    /^[A-Za-z0-9_-]{8,100}$/.test(user.id);
}

/**
 * Dependency-injected login boundary. All account, moderator-grant, MFA and
 * session operations must be implemented by trusted server callbacks.
 * Browser input is limited to credentials, a one-time MFA challenge and code.
 */
export function createModeratorLoginService({
  authenticatePassword,
  createMfaChallenge,
  verifyMfaChallenge,
  createSession,
  allowAttempt,
  allowedOrigin,
  clock = () => Date.now()
}) {
  for (const [name, callback] of Object.entries({
    authenticatePassword, createMfaChallenge, verifyMfaChallenge, createSession, allowAttempt
  })) {
    if (typeof callback !== "function") throw new TypeError(`${name} must be a server-side callback.`);
  }
  let trustedOrigin;
  try {
    trustedOrigin = new URL(allowedOrigin);
    if (trustedOrigin.protocol !== "https:" || trustedOrigin.origin !== allowedOrigin) throw new Error("origin");
  } catch {
    throw new TypeError("A single HTTPS origin is required.");
  }

  return async function handleModeratorLogin(request) {
    if (!request || request.method !== "POST") return json({ error: "Method not allowed." }, 405, { Allow: "POST" });
    if (request.headers.get("Origin") !== trustedOrigin.origin) return json({ error: "Forbidden." }, 403);
    let permitted = false;
    try { permitted = await allowAttempt(request); } catch { return json({ error: "Sign-in is temporarily unavailable." }, 503); }
    if (permitted !== true) return json({ error: "Too many sign-in attempts. Try again later." }, 429);
    const contentType = request.headers.get("Content-Type") || "";
    if (!/^application\/json(?:\s*;|$)/i.test(contentType)) return json({ error: "JSON request required." }, 415);

    let body;
    try {
      const raw = await request.text();
      if (raw.length > 4096) return json({ error: "Request too large." }, 413);
      body = JSON.parse(raw);
    } catch {
      return json({ error: "Invalid request." }, 400);
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) return json({ error: "Invalid request." }, 400);

    if (body.action === "password") {
      if (Object.keys(body).some(key => !["action", "email", "password"].includes(key)) ||
          typeof body.email !== "string" || body.email.length > 190 ||
          !EMAIL_PATTERN.test(body.email.trim()) || typeof body.password !== "string" ||
          body.password.length < 10 || body.password.length > 128) {
        return json({ error: "Invalid credentials." }, 400);
      }
      let user;
      try {
        user = await authenticatePassword({ email: body.email.trim().toLowerCase(), password: body.password });
      } catch {
        return json({ error: "Sign-in is temporarily unavailable." }, 503);
      }
      if (!validModerator(user)) return json({ error: "Invalid credentials or moderator access unavailable." }, 401);
      let challenge;
      try {
        challenge = await createMfaChallenge({ userId: user.id });
      } catch {
        return json({ error: "MFA challenge is temporarily unavailable." }, 503);
      }
      const challengeExpiry = Date.parse(challenge?.expiresAt);
      const currentTime = Number(clock());
      if (!challenge || typeof challenge.token !== "string" || !CHALLENGE_PATTERN.test(challenge.token) ||
          !Number.isFinite(challengeExpiry) || !Number.isFinite(currentTime) ||
          challengeExpiry <= currentTime || challengeExpiry > currentTime + 5 * 60 * 1000) {
        return json({ error: "MFA challenge could not be created." }, 503);
      }
      return json({ mfaRequired: true, challenge: challenge.token, expiresAt: challenge.expiresAt }, 200);
    }

    if (body.action === "mfa") {
      if (Object.keys(body).some(key => !["action", "challenge", "code"].includes(key)) ||
          typeof body.challenge !== "string" || !CHALLENGE_PATTERN.test(body.challenge) ||
          typeof body.code !== "string" || !MFA_CODE_PATTERN.test(body.code)) {
        return json({ error: "A valid challenge and MFA code are required." }, 400);
      }
      let verified;
      try {
        verified = await verifyMfaChallenge({ challenge: body.challenge, code: body.code });
      } catch {
        return json({ error: "MFA verification is temporarily unavailable." }, 503);
      }
      if (!verified || !validModerator(verified.user) ||
          typeof verified.mfaVerifiedAt !== "string" ||
          !Number.isFinite(Date.parse(verified.mfaVerifiedAt)) ||
          Date.parse(verified.mfaVerifiedAt) > Number(clock())) {
        return json({ error: "The challenge or MFA code is invalid." }, 401);
      }
      let created;
      try {
        created = await createSession({ userId: verified.user.id, mfaVerifiedAt: verified.mfaVerifiedAt });
      } catch {
        return json({ error: "Moderator session could not be created." }, 503);
      }
      if (!created || typeof created.cookieToken !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(created.cookieToken)) {
        return json({ error: "Moderator session could not be created." }, 503);
      }
      return json({ authenticated: true, role: "moderator" }, 200, {
        "Set-Cookie": cookie(created.cookieToken, namedModeratorSessionCookiePolicy.maxAgeSeconds)
      });
    }

    return json({ error: "Invalid action." }, 400);
  };
}

export function moderatorLogoutResponse() {
  return json({ success: true }, 200, {
    "Set-Cookie": cookie("", 0)
  });
}
