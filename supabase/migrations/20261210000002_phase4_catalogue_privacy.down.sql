DROP TABLE IF EXISTS listing_pending_edits;
DROP TABLE IF EXISTS listing_images;
DROP TABLE IF EXISTS listings;
DROP TABLE IF EXISTS categories;

DROP TYPE IF EXISTS shipping_scope;
DROP TYPE IF EXISTS price_unit;
DROP TYPE IF EXISTS price_mode;
DROP TYPE IF EXISTS listing_status;
DROP TYPE IF EXISTS listing_type;

ALTER TABLE media_assets
  DROP CONSTRAINT IF EXISTS media_assets_kind_check;

ALTER TABLE media_assets
  ADD CONSTRAINT media_assets_kind_check CHECK (kind IN ('COVER', 'PHOTO', 'GALLERY'));
