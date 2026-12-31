from pathlib import Path
import sqlite3

migration = Path("migrations/20270101_rate_limits.sql").read_text(encoding="utf-8")
db = sqlite3.connect(":memory:")
db.executescript(migration)
db.executescript(migration)  # migration must be idempotent
schema = db.execute("SELECT sql FROM sqlite_master WHERE type='table' AND name='pp_rate_limits'").fetchone()
assert schema, "pp_rate_limits table was not created"
db.execute("INSERT INTO pp_rate_limits(key,count,window_start) VALUES(?,?,?)", ("test-key", 1, 1800000000))
row = db.execute("SELECT count,window_start FROM pp_rate_limits WHERE key=?", ("test-key",)).fetchone()
assert row == (1, 1800000000), row
try:
    db.execute("INSERT INTO pp_rate_limits(key,count,window_start) VALUES(?,?,?)", ("bad-key", -1, 1800000000))
    raise AssertionError("Negative rate-limit count was accepted")
except sqlite3.IntegrityError:
    pass
print("Rate-limit D1 migration: PASS")
print("Idempotent application: PASS")
print("Non-negative counter constraint: PASS")
