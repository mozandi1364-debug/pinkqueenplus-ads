-- 1,000 scoped AI-product quality micro-agents (20 domains x 50 factors).
CREATE TABLE IF NOT EXISTS pp_hive_ai_quality_agents (
  agent_id TEXT PRIMARY KEY,
  scope_key TEXT NOT NULL,
  factor_key TEXT NOT NULL,
  title TEXT NOT NULL,
  check_mode TEXT NOT NULL DEFAULT 'evidence_gated',
  priority INTEGER NOT NULL DEFAULT 50,
  status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','paused','retired')),
  last_status TEXT,
  last_run INTEGER,
  next_run INTEGER NOT NULL DEFAULT 0,
  last_result_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(scope_key,factor_key)
);
CREATE INDEX IF NOT EXISTS idx_pp_hive_ai_quality_due ON pp_hive_ai_quality_agents(status,next_run,priority);
CREATE TABLE IF NOT EXISTS pp_hive_ai_quality_findings (
  finding_id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  severity TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  evidence_json TEXT,
  recommendation TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(agent_id) REFERENCES pp_hive_ai_quality_agents(agent_id)
);
WITH scopes(scope_key,scope_title) AS (
  VALUES
  ('reliability','Reliability'),('security','Security'),('privacy','Privacy'),('performance','Performance'),
  ('accessibility','Accessibility'),('mobile_ux','Mobile UX'),('onboarding','Onboarding'),('discovery','Discovery'),
  ('seo','SEO'),('content','Content Quality'),('localization','Localization'),('trust','Trust & Safety'),
  ('publisher','Publisher Experience'),('advertiser','Advertiser Experience'),('matching','Ad Matching'),
  ('analytics','Analytics'),('growth','Growth & Retention'),('operations','Operations'),('architecture','Architecture'),
  ('ai_governance','AI Governance')
),
factors(factor_key,factor_title,priority) AS (
  VALUES
  ('api_health','API Health',100),('database_connectivity','Database Connectivity',100),
  ('authentication_sessions','Authentication Sessions',95),('authorization_boundaries','Authorization Boundaries',95),
  ('rate_limits','Rate Limits',90),('input_validation','Input Validation',90),('output_validation','Output Validation',90),
  ('audit_trail','Audit Trail',85),('task_queue_health','Task Queue Health',95),('retry_policy','Retry Policy',85),
  ('error_handling','Error Handling',90),('observability','Observability',90),('alerting','Alerting',80),
  ('latency','Latency',85),('throughput','Throughput',80),('caching','Caching',75),
  ('asset_optimization','Asset Optimization',75),('mobile_layout','Mobile Layout',90),('keyboard_access','Keyboard Accessibility',75),
  ('screen_reader','Screen Reader Support',75),('color_contrast','Color Contrast',70),('navigation_clarity','Navigation Clarity',85),
  ('onboarding_completion','Onboarding Completion',85),('form_friction','Form Friction',80),('search_quality','Search Quality',80),
  ('filter_quality','Filter Quality',75),('listing_quality','Listing Quality',90),('publisher_supply','Publisher Supply',100),
  ('advertiser_demand','Advertiser Demand',95),('category_coverage','Category Coverage',80),
  ('geographic_coverage','Geographic Coverage',85),('language_coverage','Language Coverage',80),
  ('localization_accuracy','Localization Accuracy',75),('seo_metadata','SEO Metadata',85),
  ('structured_data','Structured Data',70),('canonical_sitemap','Canonical & Sitemap',75),
  ('content_accuracy','Content Accuracy',85),('trust_signals','Trust Signals',90),
  ('moderation_queue','Moderation Queue',95),('fraud_detection','Fraud Detection',80),
  ('privacy_controls','Privacy Controls',95),('data_minimization','Data Minimization',85),
  ('consent_management','Consent Management',90),('retention_policy','Retention Policy',80),
  ('backup_recovery','Backup & Recovery',85),('deployment_rollback','Deployment Rollback',85),
  ('regression_testing','Regression Testing',90),('cost_controls','Cost Controls',85),
  ('conversion_tracking','Conversion Tracking',80),('feedback_loop','Feedback Loop',75)
)
INSERT OR IGNORE INTO pp_hive_ai_quality_agents(agent_id,scope_key,factor_key,title,priority,next_run)
SELECT 'ai-quality:'||s.scope_key||':'||f.factor_key,s.scope_key,f.factor_key,s.scope_title||' — '||f.factor_title,f.priority,0
FROM scopes s CROSS JOIN factors f;
