-- Email outreach specialist agents (additive, review-first foundation)
-- Does not send email, scrape contacts, or alter existing marketplace records.

CREATE TABLE IF NOT EXISTS pp_outreach_contacts (
  contact_id TEXT PRIMARY KEY,
  business_name TEXT NOT NULL,
  email TEXT NOT NULL,
  website_host TEXT,
  country_code TEXT,
  region TEXT,
  city TEXT,
  preferred_language TEXT,
  industry TEXT,
  business_context_json TEXT NOT NULL DEFAULT '{}',
  source_type TEXT NOT NULL CHECK(source_type IN ('user_supplied','inbound','public_business_contact')),
  permission_basis TEXT NOT NULL CHECK(permission_basis IN ('explicit_opt_in','existing_relationship','legitimate_interest_review_required','unknown')),
  permission_evidence TEXT,
  suppression_status TEXT NOT NULL DEFAULT 'clear' CHECK(suppression_status IN ('clear','opted_out','bounced','complaint','blocked')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(email)
);

CREATE INDEX IF NOT EXISTS idx_pp_outreach_contacts_review
  ON pp_outreach_contacts(permission_basis,suppression_status,created_at);

CREATE TABLE IF NOT EXISTS pp_outreach_analyses (
  analysis_id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES pp_outreach_contacts(contact_id),
  agent_kind TEXT NOT NULL CHECK(agent_kind IN ('language','culture_context','local_market','industry_role','communication_style','ethical_persuasion','copywriter','quality_gate')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK(status IN ('queued','done','blocked','failed')),
  evidence_json TEXT NOT NULL DEFAULT '{}',
  result_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pp_outreach_analyses_contact
  ON pp_outreach_analyses(contact_id,created_at);

CREATE TABLE IF NOT EXISTS pp_outreach_drafts (
  draft_id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES pp_outreach_contacts(contact_id),
  language TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  personalization_evidence_json TEXT NOT NULL DEFAULT '{}',
  quality_status TEXT NOT NULL DEFAULT 'pending' CHECK(quality_status IN ('pending','passed','blocked','needs_human_review')),
  human_approval_status TEXT NOT NULL DEFAULT 'pending' CHECK(human_approval_status IN ('pending','approved','rejected')),
  send_status TEXT NOT NULL DEFAULT 'not_sent' CHECK(send_status IN ('not_sent','sent','failed')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  approved_at TEXT,
  sent_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_pp_outreach_drafts_review
  ON pp_outreach_drafts(human_approval_status,quality_status,created_at);

CREATE TABLE IF NOT EXISTS pp_outreach_suppressions (
  email_hash TEXT PRIMARY KEY,
  reason TEXT NOT NULL CHECK(reason IN ('opt_out','bounce','complaint','manual_block')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
