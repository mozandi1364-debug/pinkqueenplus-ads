#!/usr/bin/env python3
"""Execute the moderator-session migration against an in-memory SQLite database."""
from pathlib import Path
import sqlite3

ROOT = Path(__file__).resolve().parents[1]
MIGRATION = ROOT / "migrations" / "20261230_moderator_sessions.sql"

def expect_integrity_error(db, sql, params=()):
    try:
        db.execute(sql, params)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(f"Expected SQLite integrity rejection: {sql}")

db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript("""
CREATE TABLE pp_users (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL,
  email_verified_at TEXT
);
CREATE TABLE pp_user_mfa (
  user_id TEXT PRIMARY KEY REFERENCES pp_users(id) ON DELETE CASCADE,
  enabled_at TEXT
);
""")
db.executescript(MIGRATION.read_text(encoding="utf-8"))

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
assert {"pp_moderator_access", "pp_moderator_sessions"} <= tables
columns = {row[1] for row in db.execute("PRAGMA table_info(pp_moderator_sessions)")}
assert "token_hash" in columns
assert "raw_token" not in columns and "cookie_token" not in columns

db.execute("INSERT INTO pp_users(id,status,email_verified_at) VALUES(?,?,?)",
           ("moderator_123456", "active", "2026-12-30T10:00:00.000Z"))
db.execute("INSERT INTO pp_user_mfa(user_id,enabled_at) VALUES(?,?)",
           ("moderator_123456", "2026-12-30T10:00:00.000Z"))
db.execute("INSERT INTO pp_moderator_access(user_id,granted_by) VALUES(?,?)",
           ("moderator_123456", "admin_ref_123"))
valid = ("a" * 64, "moderator_123456", "2026-12-30T11:00:00.000Z",
         "2026-12-30T19:00:00.000Z", "2026-12-30T10:30:00.000Z", None)
db.execute("""INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at,revoked_at)
VALUES(?,?,?,?,?,?)""", valid)
assert db.execute("SELECT count(*) FROM pp_moderator_sessions").fetchone()[0] == 1

expect_integrity_error(db, """INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at)
VALUES(?,?,?,?,?)""", ("a" * 64, "moderator_123456", valid[2], valid[3], valid[4]))

expect_integrity_error(db, """INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at)
VALUES(?,?,?,?,?)""", ("z" * 64, "moderator_123456", valid[2], valid[3], valid[4]))
expect_integrity_error(db, """INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at)
VALUES(?,?,?,?,?)""", ("b" * 64, "moderator_123456", valid[2], valid[2], valid[4]))
expect_integrity_error(db, """INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at)
VALUES(?,?,?,?,?)""", ("c" * 64, "moderator_123456", valid[2], valid[3], "2026-12-30T12:00:00.000Z"))
expect_integrity_error(db, """INSERT INTO pp_moderator_sessions
(token_hash,user_id,created_at,expires_at,mfa_verified_at)
VALUES(?,?,?,?,?)""", ("d" * 64, "unknown_user_123", valid[2], valid[3], valid[4]))
expect_integrity_error(db, """INSERT INTO pp_moderator_access(user_id,granted_by)
VALUES(?,?)""", ("unknown_user_123", "admin_ref_123"))

db.execute("UPDATE pp_moderator_sessions SET revoked_at=? WHERE token_hash=?",
           ("2026-12-30T12:00:00.000Z", "a" * 64))
assert db.execute("SELECT revoked_at IS NOT NULL FROM pp_moderator_sessions WHERE token_hash=?",
                  ("a" * 64,)).fetchone()[0] == 1

# Revoking the grant remains a separate, immediately checkable server-side gate.
db.execute("UPDATE pp_moderator_access SET revoked_at=? WHERE user_id=?",
           ("2026-12-30T12:01:00.000Z", "moderator_123456"))
assert db.execute("SELECT revoked_at IS NOT NULL FROM pp_moderator_access WHERE user_id=?",
                  ("moderator_123456",)).fetchone()[0] == 1

# No moderator grants or sessions are seeded by the migration itself.
db2 = sqlite3.connect(":memory:")
db2.execute("PRAGMA foreign_keys = ON")
db2.executescript("""
CREATE TABLE pp_users (id TEXT PRIMARY KEY, status TEXT NOT NULL, email_verified_at TEXT);
CREATE TABLE pp_user_mfa (user_id TEXT PRIMARY KEY REFERENCES pp_users(id), enabled_at TEXT);
""")
db2.executescript(MIGRATION.read_text(encoding="utf-8"))
assert db2.execute("SELECT count(*) FROM pp_moderator_access").fetchone()[0] == 0
assert db2.execute("SELECT count(*) FROM pp_moderator_sessions").fetchone()[0] == 0

print("MODERATOR SESSION MIGRATION SQLITE INTEGRATION: PASS")
print("Foreign keys, token hash format, chronology, MFA chronology, revocation, and empty-by-default: PASS")
