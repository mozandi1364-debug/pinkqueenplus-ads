import sqlite3
from pathlib import Path

migration = Path("migrations/20270101_moderator_access_sessions.sql").read_text(encoding="utf-8")
db = sqlite3.connect(":memory:")
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys = ON")
db.execute("CREATE TABLE pp_users (id TEXT PRIMARY KEY)")
db.executescript(migration)

# Migration is additive and must never grant moderator access by itself.
assert db.execute("SELECT COUNT(*) FROM pp_moderator_access").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM pp_moderator_sessions").fetchone()[0] == 0

db.execute("INSERT INTO pp_users(id) VALUES (?)", ("user-1",))
db.execute(
    "INSERT INTO pp_moderator_access(user_id, granted_by, grant_reason) VALUES (?, ?, ?)",
    ("user-1", "test-operator", "isolated schema contract test"),
)
db.execute(
    "INSERT INTO pp_moderator_sessions(token_hash, user_id, expires_at, mfa_verified_at) VALUES (?, ?, ?, ?)",
    ("a" * 64, "user-1", "2099-01-01T00:00:00Z", "2027-01-01T00:00:00Z"),
)
assert db.execute("SELECT COUNT(*) FROM pp_moderator_access WHERE revoked_at IS NULL").fetchone()[0] == 1
assert db.execute("SELECT COUNT(*) FROM pp_moderator_sessions WHERE revoked_at IS NULL").fetchone()[0] == 1

# Unique user access row prevents duplicate active grants.
try:
    db.execute(
        "INSERT INTO pp_moderator_access(user_id, granted_by, grant_reason) VALUES (?, ?, ?)",
        ("user-1", "test-operator", "duplicate"),
    )
except sqlite3.IntegrityError:
    pass
else:
    raise AssertionError("duplicate moderator access row was accepted")

# Session token hashes must be lowercase SHA-256 hex and MFA proof is mandatory.
for digest, mfa_time in (("z" * 64, "2027-01-01T00:00:00Z"), ("b" * 64, None)):
    try:
        db.execute(
            "INSERT INTO pp_moderator_sessions(token_hash, user_id, expires_at, mfa_verified_at) VALUES (?, ?, ?, ?)",
            (digest, "user-1", "2099-01-01T00:00:00Z", mfa_time),
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError("invalid moderator session row was accepted")

# Revoked access and sessions remain represented but are no longer active.
db.execute("UPDATE pp_moderator_access SET revoked_at=CURRENT_TIMESTAMP WHERE user_id='user-1'")
db.execute("UPDATE pp_moderator_sessions SET revoked_at=CURRENT_TIMESTAMP WHERE token_hash=?", ("a" * 64,))
assert db.execute("SELECT COUNT(*) FROM pp_moderator_access WHERE revoked_at IS NULL").fetchone()[0] == 0
assert db.execute("SELECT COUNT(*) FROM pp_moderator_sessions WHERE revoked_at IS NULL").fetchone()[0] == 0

print("MODERATOR ACCESS/SESSION MIGRATION: PASS (empty-by-default, grants, MFA session constraint, revocation)")
