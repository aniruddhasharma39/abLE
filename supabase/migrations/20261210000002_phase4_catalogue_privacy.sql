-- Phase 4: Categories, Listings, ListingImages, ListingPendingEdits
-- SRS 7.4, 7.8, FR-CAT-01..11, FR-PRIV-01..04

ALTER TABLE media_assets
  DROP CONSTRAINT IF EXISTS media_assets_kind_check;

ALTER TABLE media_assets
  ADD CONSTRAINT media_assets_kind_check CHECK (kind IN ('COVER', 'PHOTO', 'GALLERY', 'LISTING'));

CREATE TYPE listing_type AS ENUM ('PRODUCT', 'SERVICE');
CREATE TYPE listing_status AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'REMOVED', 'HIDDEN_BY_ADMIN');
CREATE TYPE price_mode AS ENUM ('PUBLIC_FIXED', 'STARTING_FROM_RANGE', 'MASKED');
CREATE TYPE price_unit AS ENUM ('PER_PIECE', 'PER_KG', 'PER_HOUR', 'PER_EVENT');
CREATE TYPE shipping_scope AS ENUM ('LOCAL_CITY', 'WITHIN_STATE', 'PAN_INDIA', 'PICKUP_ONLY');

CREATE TABLE IF NOT EXISTS categories (
  category_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  type listing_type NOT NULL,
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (type, name_en)
);

CREATE TABLE IF NOT EXISTS listings (
  listing_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  type listing_type NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(category_id),
  title VARCHAR(100) NOT NULL,
  description TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  status listing_status NOT NULL DEFAULT 'DRAFT',
  price_mode price_mode NOT NULL DEFAULT 'MASKED',
  price_min NUMERIC(12, 2),
  price_max NUMERIC(12, 2),
  price_unit price_unit,
  moq INT CHECK (moq IS NULL OR moq >= 1),
  lead_time_days INT CHECK (lead_time_days IS NULL OR (lead_time_days >= 0 AND lead_time_days <= 365)),
  shipping_scope shipping_scope,
  corporate_bulk_available BOOLEAN NOT NULL DEFAULT FALSE,
  customization_available BOOLEAN NOT NULL DEFAULT FALSE,
  bulk_capacity_per_month INT CHECK (bulk_capacity_per_month IS NULL OR bulk_capacity_per_month >= 1),
  fssai_number VARCHAR(14),
  travel_radius_km INT CHECK (travel_radius_km IS NULL OR (travel_radius_km >= 0 AND travel_radius_km <= 5000)),
  online_only BOOLEAN NOT NULL DEFAULT FALSE,
  event_types TEXT[] NOT NULL DEFAULT '{}',
  availability_window TEXT,
  group_size_range TEXT,
  duration_range TEXT,
  sample_links JSONB NOT NULL DEFAULT '[]'::jsonb,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_listings_seller_status ON listings(seller_id, status);
CREATE INDEX IF NOT EXISTS idx_listings_category ON listings(category_id, status);
CREATE INDEX IF NOT EXISTS idx_listings_city_state ON listings(city, state);

CREATE TABLE IF NOT EXISTS listing_images (
  listing_image_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(listing_id) ON DELETE CASCADE,
  media_id UUID NOT NULL REFERENCES media_assets(media_id) ON DELETE CASCADE,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (listing_id, media_id)
);

CREATE TABLE IF NOT EXISTS listing_pending_edits (
  edit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id UUID NOT NULL REFERENCES listings(listing_id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  proposed_payload JSONB NOT NULL,
  flag_reasons TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE listing_pending_edits ENABLE ROW LEVEL SECURITY;
