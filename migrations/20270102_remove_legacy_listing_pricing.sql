-- Remove obsolete pricing fields from the free-only marketplace schema.
-- This is a standalone D1 schema migration. Do not run the full Wrangler migration
-- backlog against Production until its migration-history baseline is reconciled.
ALTER TABLE pp_listings DROP COLUMN price_text;
ALTER TABLE pp_listings DROP COLUMN pricing_model;
