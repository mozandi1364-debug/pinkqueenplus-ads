import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

test("moderator access and MFA session migration is additive, empty-by-default, and revocable", () => {
  const migration = readFileSync(new URL("../migrations/20270101_moderator_access_sessions.sql", import.meta.url), "utf8");
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("CREATE TABLE pp_users (id TEXT PRIMARY KEY)");
  db.exec(migration);

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_access").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_sessions").get().n, 0);

  db.prepare("INSERT INTO pp_users(id) VALUES (?)").run("user-1");
  db.prepare("INSERT INTO pp_moderator_access(user_id,granted_by,grant_reason) VALUES (?,?,?)")
    .run("user-1", "test-operator", "isolated schema contract test");
  db.prepare("INSERT INTO pp_moderator_sessions(token_hash,user_id,expires_at,mfa_verified_at) VALUES (?,?,?,?)")
    .run("a".repeat(64), "user-1", "2099-01-01T00:00:00Z", "2027-01-01T00:00:00Z");

  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_access WHERE revoked_at IS NULL").get().n, 1);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_sessions WHERE revoked_at IS NULL").get().n, 1);

  assert.throws(() => db.prepare("INSERT INTO pp_moderator_access(user_id,granted_by,grant_reason) VALUES (?,?,?)")
    .run("user-1", "test-operator", "duplicate"), /UNIQUE constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO pp_moderator_sessions(token_hash,user_id,expires_at,mfa_verified_at) VALUES (?,?,?,?)")
    .run("z".repeat(64), "user-1", "2099-01-01T00:00:00Z", "2027-01-01T00:00:00Z"), /CHECK constraint failed/);
  assert.throws(() => db.prepare("INSERT INTO pp_moderator_sessions(token_hash,user_id,expires_at,mfa_verified_at) VALUES (?,?,?,?)")
    .run("b".repeat(64), "user-1", "2099-01-01T00:00:00Z", null), /NOT NULL constraint failed/);

  db.prepare("UPDATE pp_moderator_access SET revoked_at=CURRENT_TIMESTAMP WHERE user_id=?").run("user-1");
  db.prepare("UPDATE pp_moderator_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=?").run("a".repeat(64));
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_access WHERE revoked_at IS NULL").get().n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM pp_moderator_sessions WHERE revoked_at IS NULL").get().n, 0);
  db.close();
});
