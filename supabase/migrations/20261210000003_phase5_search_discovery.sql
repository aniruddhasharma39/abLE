-- Phase 5: Derived Search Index (pg_trgm + tsvector)
-- SRS FR-SRCH-01..08, SA-03, NFR-SEC-10

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TABLE IF NOT EXISTS search_index (
  listing_id UUID PRIMARY KEY REFERENCES listings(listing_id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  type listing_type NOT NULL,
  category_id UUID NOT NULL REFERENCES categories(category_id) ON DELETE CASCADE,
  category_name_en TEXT NOT NULL,
  category_name_hi TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  tags TEXT[] NOT NULL DEFAULT '{}',
  seller_name TEXT NOT NULL,
  seller_slug TEXT,
  headline TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  availability_status availability_status NOT NULL,
  corporate_bulk_available BOOLEAN NOT NULL DEFAULT FALSE,
  price_mode price_mode NOT NULL,
  -- Public prices only; NULL whenever price_mode = 'MASKED' (SA-03, FR-PRIV-03)
  public_price_min NUMERIC(12, 2),
  public_price_max NUMERIC(12, 2),
  price_unit price_unit,
  first_image_id UUID,
  first_image_alt TEXT,
  search_text TEXT NOT NULL,
  search_vector TSVECTOR NOT NULL,
  listing_updated_at TIMESTAMPTZ NOT NULL,
  seller_updated_at TIMESTAMPTZ NOT NULL,
  indexed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_search_vector ON search_index USING GIN (search_vector);
CREATE INDEX IF NOT EXISTS idx_search_text_trgm ON search_index USING GIN (search_text gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_search_filters ON search_index (type, category_id, city, state, availability_status, price_mode);
CREATE INDEX IF NOT EXISTS idx_search_public_price ON search_index (public_price_min, public_price_max);

ALTER TABLE search_index ENABLE ROW LEVEL SECURITY;
