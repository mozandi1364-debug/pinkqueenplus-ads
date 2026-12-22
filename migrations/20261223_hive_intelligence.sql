-- PinkQueenPlus Hive Intelligence foundation
-- Safe additive migration: does not modify existing marketplace tables.
CREATE TABLE IF NOT EXISTS pp_hive_goals (
  goal_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','completed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS pp_hive_tasks (
  task_id TEXT PRIMARY KEY,
  goal_id TEXT NOT NULL REFERENCES pp_hive_goals(goal_id),
  agent_kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','running','done','failed','blocked')),
  priority INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  available_at INTEGER NOT NULL DEFAULT (unixepoch()),
  locked_until INTEGER,
  result_json TEXT,
  error_code TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_tasks_due ON pp_hive_tasks(status,available_at,priority,created_at);
CREATE TABLE IF NOT EXISTS pp_hive_events (
  event_id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES pp_hive_tasks(task_id),
  goal_id TEXT NOT NULL REFERENCES pp_hive_goals(goal_id),
  event_type TEXT NOT NULL,
  payload_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_events_goal ON pp_hive_events(goal_id,created_at);
INSERT OR IGNORE INTO pp_hive_goals(goal_id,title,status)
VALUES('hive-site-health-v1','Continuously improve PinkQueenPlus Ads through verified microtasks','active');
INSERT OR IGNORE INTO pp_hive_tasks(task_id,goal_id,agent_kind,priority)
VALUES
('hive-task-api-health-v1','hive-site-health-v1','api_health',100),
('hive-task-publisher-supply-v1','hive-site-health-v1','publisher_supply',90),
('hive-task-member-growth-v1','hive-site-health-v1','member_growth',80),
('hive-task-campaign-activity-v1','hive-site-health-v1','campaign_activity',70),
('hive-task-trust-queue-v1','hive-site-health-v1','trust_queue',60);
