-- Additive orchestration tables. Existing marketplace and agent rows are untouched.
CREATE TABLE IF NOT EXISTS pp_hive_workflow_runs (
 workflow_id TEXT PRIMARY KEY, source_agent_id TEXT NOT NULL, scope_key TEXT NOT NULL, factor_key TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','blocked','completed','failed','cancelled')),
 input_evidence_json TEXT NOT NULL, summary_json TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_workflow_runs_status ON pp_hive_workflow_runs(status,created_at);
CREATE TABLE IF NOT EXISTS pp_hive_workflow_tasks (
 workflow_task_id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL,
 stage_key TEXT NOT NULL CHECK(stage_key IN ('evidence_review','independent_verification','root_cause','remediation_proposal','test_design','independent_review','report')),
 sequence_no INTEGER NOT NULL, assigned_agent_id TEXT NOT NULL, depends_on_json TEXT NOT NULL DEFAULT '[]',
 status TEXT NOT NULL DEFAULT 'blocked' CHECK(status IN ('blocked','queued','running','completed','failed','skipped')),
 input_json TEXT NOT NULL, output_json TEXT, evidence_refs_json TEXT NOT NULL DEFAULT '[]',
 attempts INTEGER NOT NULL DEFAULT 0, max_attempts INTEGER NOT NULL DEFAULT 2, lease_until INTEGER,
 idempotency_key TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, completed_at TEXT,
 FOREIGN KEY(workflow_id) REFERENCES pp_hive_workflow_runs(workflow_id),
 FOREIGN KEY(assigned_agent_id) REFERENCES pp_hive_ai_quality_agents(agent_id)
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_workflow_tasks_ready ON pp_hive_workflow_tasks(status,sequence_no,created_at);
CREATE INDEX IF NOT EXISTS idx_pp_hive_workflow_tasks_workflow ON pp_hive_workflow_tasks(workflow_id,sequence_no);
CREATE TABLE IF NOT EXISTS pp_hive_workflow_events (
 event_id TEXT PRIMARY KEY, workflow_id TEXT NOT NULL, workflow_task_id TEXT,
 event_type TEXT NOT NULL, payload_json TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY(workflow_id) REFERENCES pp_hive_workflow_runs(workflow_id),
 FOREIGN KEY(workflow_task_id) REFERENCES pp_hive_workflow_tasks(workflow_task_id)
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_workflow_events_recent ON pp_hive_workflow_events(workflow_id,created_at);
