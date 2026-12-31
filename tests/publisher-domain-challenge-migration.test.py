import sqlite3
from pathlib import Path

migration = Path("migrations/20261231_publisher_domain_challenges.sql").read_text(encoding="utf-8")
db = sqlite3.connect(":memory:")
db.row_factory = sqlite3.Row
db.execute("PRAGMA foreign_keys = ON")
db.executescript(migration)

db.execute(
    "INSERT INTO pp_publisher_domain_challenges "
    "(challenge_id, candidate_id, hostname, nonce_digest, expires_at) VALUES (?, ?, ?, ?, ?)",
    ("live-1", "candidate-1", "publisher.example", "a" * 64, 5000),
)
row = db.execute(
    "SELECT nonce_digest, expires_at FROM pp_publisher_domain_challenges WHERE challenge_id = ?",
    ("live-1",),
).fetchone()
assert row["nonce_digest"] == "a" * 64 and row["expires_at"] == 5000

# Atomic one-time consumption returns the deleted row once.
consumed = db.execute(
    "DELETE FROM pp_publisher_domain_challenges "
    "WHERE challenge_id = ? AND nonce_digest = ? AND expires_at > ? RETURNING challenge_id",
    ("live-1", "a" * 64, 4000),
).fetchone()
assert consumed["challenge_id"] == "live-1"
assert db.execute(
    "DELETE FROM pp_publisher_domain_challenges "
    "WHERE challenge_id = ? AND nonce_digest = ? AND expires_at > ? RETURNING challenge_id",
    ("live-1", "a" * 64, 4000),
).fetchone() is None

# Expired challenges cannot be consumed.
db.execute(
    "INSERT INTO pp_publisher_domain_challenges "
    "(challenge_id, candidate_id, hostname, nonce_digest, expires_at) VALUES (?, ?, ?, ?, ?)",
    ("expired-1", "candidate-1", "publisher.example", "b" * 64, 1000),
)
assert db.execute(
    "DELETE FROM pp_publisher_domain_challenges "
    "WHERE challenge_id = ? AND nonce_digest = ? AND expires_at > ? RETURNING challenge_id",
    ("expired-1", "b" * 64, 1000),
).fetchone() is None

# Schema rejects malformed digests and non-positive expiry.
for challenge_id, digest, expiry in (
    ("bad-digest", "z" * 64, 5000),
    ("short-digest", "abc", 5000),
    ("bad-expiry", "c" * 64, 0),
):
    try:
        db.execute(
            "INSERT INTO pp_publisher_domain_challenges "
            "(challenge_id, candidate_id, hostname, nonce_digest, expires_at) VALUES (?, ?, ?, ?, ?)",
            (challenge_id, "candidate-1", "publisher.example", digest, expiry),
        )
    except sqlite3.IntegrityError:
        pass
    else:
        raise AssertionError(f"schema accepted invalid row: {challenge_id}")

print("D1 SQLITE MIGRATION CONTRACT: PASS (schema, digest constraints, expiry, one-time DELETE RETURNING)")
