-- Publisher-controlled availability lifecycle for free marketplace listings.
-- Existing listings start unconfirmed and remain excluded until the owner confirms availability.
ALTER TABLE pp_listings ADD COLUMN availability_status TEXT NOT NULL DEFAULT 'unconfirmed'
  CHECK(availability_status IN ('unconfirmed','confirmed','unavailable'));
ALTER TABLE pp_listings ADD COLUMN availability_confirmed_at TEXT;
ALTER TABLE pp_listings ADD COLUMN availability_expires_at TEXT;
CREATE INDEX pp_listings_availability_expiry
  ON pp_listings(availability_status,availability_expires_at,status,owner_verification_status);
