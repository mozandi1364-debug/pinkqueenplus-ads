-- Additive indexes for approved listing discovery filters.
-- Pricing is intentionally excluded because the marketplace is free-only.
CREATE INDEX IF NOT EXISTS idx_pp_listings_status_country_created
  ON pp_listings(status, country, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_listings_status_category_created
  ON pp_listings(status, category, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_listings_status_language_created
  ON pp_listings(status, language, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pp_listings_status_format_created
  ON pp_listings(status, media_format, created_at DESC);
