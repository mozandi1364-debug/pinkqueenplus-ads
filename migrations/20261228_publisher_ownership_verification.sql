-- Additive ownership verification gate for public publisher inventory.
-- Existing listings remain intact but stay private until a human moderator records evidence.
ALTER TABLE pp_listings ADD COLUMN ownership_evidence_url TEXT;
ALTER TABLE pp_listings ADD COLUMN owner_verification_status TEXT NOT NULL DEFAULT 'pending' CHECK(owner_verification_status IN ('pending','verified','rejected'));
ALTER TABLE pp_listings ADD COLUMN owner_verification_method TEXT;
ALTER TABLE pp_listings ADD COLUMN owner_verification_note TEXT;
ALTER TABLE pp_listings ADD COLUMN owner_verified_at TEXT;
ALTER TABLE pp_listings ADD COLUMN owner_verified_by TEXT;
CREATE INDEX pp_listings_owner_verification_status ON pp_listings(owner_verification_status,status,created_at DESC);
