import { createModeratorLoginService, moderatorLogoutResponse } from "./moderator-login-service.mjs";
import { createD1ModeratorSessionStore } from "./moderator-session-d1-store.mjs";
import { digestModeratorSessionToken } from "./named-moderator-session-auth.mjs";
import { decryptTotpSecret, verifyTotp } from "./auth/totp.mjs";

const encoder = new TextEncoder();
const hash = async value => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))), byte => byte.toString(16).padStart(2, "0")).join("");
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: encoder.encode(salt), iterations: 100000, hash: "SHA-256" }, key, 256);
  return Array.from(new Uint8Array(bits), byte => byte.toString(16).padStart(2, "0")).join("");
}
function readCookie(request) {
  const header = request.headers.get("Cookie") || "";
  if (header.length > 8192) return null;
  const values = header.split(";").map(part => part.trim()).filter(part => part.startsWith("__Host-pp_admin_session="));
  if (values.length !== 1) return null;
  const token = values[0].slice("__Host-pp_admin_session=".length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function createModeratorLoginRoute({ db, encryptionKey, allowedOrigin, clock = () => Date.now(), allowAttempt }) {
  if (!db?.prepare) throw new TypeError("D1 database binding required.");
  if (!encryptionKey) throw new TypeError("MFA encryption key required.");
  const sessions = createD1ModeratorSessionStore(db, { clock: () => new Date(Number(clock())) });
  const service = createModeratorLoginService({
    allowedOrigin, clock, allowAttempt,
    authenticatePassword: async ({ email, password }) => {
      const row = await db.prepare("SELECT u.id,u.password_salt,u.password_hash,u.status,u.email_verified_at,ma.user_id AS moderator_user_id,ma.revoked_at AS grant_revoked_at,m.enabled_at FROM pp_users u LEFT JOIN pp_moderator_access ma ON ma.user_id=u.id LEFT JOIN pp_user_mfa m ON m.user_id=u.id WHERE u.email=? LIMIT 1").bind(email).first();
      if (!row || row.status !== "active" || !row.email_verified_at || !row.moderator_user_id || row.grant_revoked_at != null || !row.enabled_at) return null;
      if (await passwordHash(password, row.password_salt) !== row.password_hash) return null;
      return { id: row.id, active: true, emailVerified: true, moderatorGrantActive: true, mfaEnrolled: true };
    },
    createMfaChallenge: async ({ userId }) => {
      const token = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("");
      const expiresAt = new Date(Number(clock()) + 5 * 60 * 1000).toISOString();
      await db.prepare("INSERT INTO pp_mfa_challenges(challenge_hash,user_id,expires_at) VALUES(?,?,?)").bind(await hash(token), userId, expiresAt).run();
      return { token, expiresAt };
    },
    verifyMfaChallenge: async ({ challenge, code }) => {
      const challengeHash = await hash(challenge);
      const claim = await db.prepare("UPDATE pp_mfa_challenges SET attempts=attempts+1 WHERE challenge_hash=? AND used_at IS NULL AND julianday(expires_at)>julianday('now') AND attempts<5 RETURNING user_id,attempts").bind(challengeHash).first();
      if (!claim) return null;
      const row = await db.prepare("SELECT u.id,u.status,u.email_verified_at,ma.revoked_at AS grant_revoked_at,m.secret_ciphertext,m.last_counter FROM pp_users u JOIN pp_moderator_access ma ON ma.user_id=u.id JOIN pp_user_mfa m ON m.user_id=u.id AND m.enabled_at IS NOT NULL WHERE u.id=?").bind(claim.user_id).first();
      if (!row || row.status !== "active" || !row.email_verified_at || row.grant_revoked_at != null) return null;
      let verified = false;
      if (/^\d{6}$/.test(code)) {
        const secret = await decryptTotpSecret(row.secret_ciphertext, encryptionKey);
        const counter = await verifyTotp(secret, code, { window: 1, lastCounter: Number(row.last_counter ?? -1) });
        if (counter !== null) {
          const updated = await db.prepare("UPDATE pp_user_mfa SET last_counter=?,updated_at=CURRENT_TIMESTAMP WHERE user_id=? AND enabled_at IS NOT NULL AND last_counter<?").bind(counter, row.id, counter).run();
          verified = Number(updated?.meta?.changes || 0) === 1;
        }
      } else {
        const consumed = await db.prepare("UPDATE pp_mfa_recovery_codes SET used_at=CURRENT_TIMESTAMP WHERE code_hash=? AND user_id=? AND used_at IS NULL RETURNING code_hash").bind(await hash(code), row.id).first();
        verified = !!consumed;
      }
      if (!verified) {
        if (claim.attempts >= 5) await db.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
        return null;
      }
      const used = await db.prepare("UPDATE pp_mfa_challenges SET used_at=CURRENT_TIMESTAMP WHERE challenge_hash=? AND used_at IS NULL").bind(challengeHash).run();
      if (Number(used?.meta?.changes || 0) !== 1) return null;
      return { user: { id: row.id, active: true, emailVerified: true, moderatorGrantActive: true, mfaEnrolled: true }, mfaVerifiedAt: new Date(Number(clock())).toISOString() };
    },
    createSession: input => sessions.create(input)
  });
  return async request => {
    const pathname = new URL(request.url).pathname;
    if (pathname.endsWith("/logout") && (request.method === "DELETE" || request.method === "POST")) {
      if (request.headers.get("Origin") !== allowedOrigin) return Response.json({ error: "Forbidden." }, { status: 403, headers: { "Cache-Control": "no-store" } });
      const token = readCookie(request);
      if (token) await sessions.revoke(await digestModeratorSessionToken(token));
      return moderatorLogoutResponse();
    }
    return service(request);
  };
}
