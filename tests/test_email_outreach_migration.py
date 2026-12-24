from pathlib import Path
import sqlite3

migration = Path("migrations/20261224_email_outreach_specialists.sql").read_text(encoding="utf-8")
db = sqlite3.connect(":memory:")
db.execute("PRAGMA foreign_keys = ON")
db.executescript(migration)

tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
expected = {"pp_outreach_contacts", "pp_outreach_analyses", "pp_outreach_drafts", "pp_outreach_suppressions"}
assert expected.issubset(tables), f"Missing tables: {expected - tables}"

db.execute("""INSERT INTO pp_outreach_contacts
(contact_id,business_name,email,source_type,permission_basis)
VALUES('c1','Example Ltd','hello@example.com','user_supplied','unknown')""")
db.execute("""INSERT INTO pp_outreach_analyses
(analysis_id,contact_id,agent_kind,status)
VALUES('a1','c1','ethical_persuasion','done')""")

try:
    db.execute("""INSERT INTO pp_outreach_analyses
    (analysis_id,contact_id,agent_kind,status)
    VALUES('a2','c1','automatic_sender','done')""")
    raise AssertionError("Unexpected agent_kind passed the CHECK constraint")
except sqlite3.IntegrityError:
    pass

print("D1 migration SQLite compatibility: PASS")
print("Required outreach tables: PASS")
print("Ethical persuasion specialist registration: PASS")
print("Unknown agent kind rejected: PASS")
