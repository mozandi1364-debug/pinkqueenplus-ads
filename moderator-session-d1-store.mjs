import { createModeratorSessionCredential } from "./named-moderator-session-auth.mjs";

const HASH_PATTERN = /^[a-f0-9]{64}$/;
const USER_ID_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;
const MAX_MFA_AGE_MS = 12 * 60 * 60 * 1000;
const MAX_SESSION_AGE_MS = 8 * 60 * 60 * 1000;

function requireDb(db) {
  if (!db || typeof db.prepare !== "function") throw new TypeError("A D1 database binding is required.");
  return db;
}

export function createD1ModeratorSessionStore(db, { clock = () => new Date() } = {}) {
  const database = requireDb(db);

  return Object.freeze({
    async create({ userId, mfaVerifiedAt }) {
      if (!USER_ID_PATTERN.test(userId || "")) throw new TypeError("A valid moderator ID is required.");
      const nowValue = clock();
      const now = nowValue instanceof Date ? nowValue.getTime() : Date.parse(nowValue);
      const mfaTime = Date.parse(mfaVerifiedAt);
      if (!Number.isFinite(now) || !Number.isFinite(mfaTime) || mfaTime > now || now - mfaTime > MAX_MFA_AGE_MS) {
        throw new TypeError("A recent, server-verified MFA timestamp is required.");
      }
      const createdAt = new Date(now).toISOString();
      const expiresAt = new Date(now + MAX_SESSION_AGE_MS).toISOString();
      const credential = await createModeratorSessionCredential({ userId, createdAt, expiresAt, mfaVerifiedAt });
      const row = credential.sessionRecord;
      const result = await database.prepare(
        "INSERT INTO pp_moderator_sessions (token_hash,user_id,created_at,expires_at,mfa_verified_at,revoked_at) SELECT ?,?,?,?,?,NULL WHERE EXISTS (SELECT 1 FROM pp_moderator_access ma JOIN pp_users u ON u.id=ma.user_id WHERE ma.user_id=? AND ma.revoked_at IS NULL AND u.status='active' AND u.email_verified_at IS NOT NULL AND EXISTS (SELECT 1 FROM pp_user_mfa m WHERE m.user_id=u.id AND m.enabled_at IS NOT NULL))"
      ).bind(row.tokenHash, row.userId, row.createdAt, row.expiresAt, row.mfaVerifiedAt, row.userId, row.userId).run();
      if (Number(result?.meta?.changes || 0) !== 1) throw new Error("Moderator grant, account status, or MFA enrollment is not eligible.");
      return Object.freeze({ cookieToken: credential.cookieToken, sessionRecord: row });
    },

    async resolve(tokenHash) {
      if (!HASH_PATTERN.test(tokenHash || "")) return null;
      const row = await database.prepare(
        "SELECT s.token_hash,s.user_id,s.created_at,s.expires_at,s.mfa_verified_at,s.revoked_at,u.status AS user_status,u.email_verified_at,ma.revoked_at AS access_revoked_at FROM pp_moderator_sessions s JOIN pp_users u ON u.id=s.user_id JOIN pp_moderator_access ma ON ma.user_id=u.id JOIN pp_user_mfa m ON m.user_id=u.id AND m.enabled_at IS NOT NULL WHERE s.token_hash=? LIMIT 1"
      ).bind(tokenHash).first();
      if (!row || row.user_status !== "active" || !row.email_verified_at || row.access_revoked_at != null) return null;
      return {
        active: row.revoked_at == null,
        revokedAt: row.revoked_at,
        expiresAt: row.expires_at,
        mfaVerifiedAt: row.mfa_verified_at,
        user: { id: row.user_id, active: true, role: "moderator" }
      };
    },

    async revoke(tokenHash) {
      if (!HASH_PATTERN.test(tokenHash || "")) return false;
      const now = clock();
      const timestamp = now instanceof Date ? now.toISOString() : new Date(now).toISOString();
      const result = await database.prepare(
        "UPDATE pp_moderator_sessions SET revoked_at=? WHERE token_hash=? AND revoked_at IS NULL"
      ).bind(timestamp, tokenHash).run();
      return Number(result?.meta?.changes || 0) === 1;
    }
  });
}
