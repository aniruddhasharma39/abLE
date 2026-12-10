-- Phase 3: Seller Profile, Portfolio, MediaAssets, Embeds, Slug Redirects, Moderation Holds
-- SRS 7.2, 7.8, FR-PROF-01..09, IF-MED-01..07

CREATE TABLE IF NOT EXISTS media_assets (
  media_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('COVER', 'PHOTO', 'GALLERY')),
  object_key TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INT NOT NULL,
  width INT,
  height INT,
  alt_text VARCHAR(250) NOT NULL DEFAULT '',
  suggested_alt_text VARCHAR(250) NOT NULL DEFAULT '',
  sort_order INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING_MODERATION', 'REMOVED')),
  moderation_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_media_assets_owner_kind_order
  ON media_assets(owner_id, kind, sort_order, created_at);

ALTER TABLE seller_profiles
  ADD COLUMN IF NOT EXISTS headline VARCHAR(120),
  ADD COLUMN IF NOT EXISTS bio TEXT,
  ADD COLUMN IF NOT EXISTS specialization_tags TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS years_experience SMALLINT CHECK (years_experience >= 0 AND years_experience <= 70),
  ADD COLUMN IF NOT EXISTS cover_image_id UUID REFERENCES media_assets(media_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS photo_id UUID REFERENCES media_assets(media_id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS contact_phone_enc TEXT,
  ADD COLUMN IF NOT EXISTS contact_email_enc TEXT,
  ADD COLUMN IF NOT EXISTS contact_whatsapp_enc TEXT,
  ADD COLUMN IF NOT EXISTS reveal_channels TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS slug_changed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS profile_embeds (
  embed_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  host TEXT NOT NULL CHECK (host IN ('YOUTUBE', 'VIMEO', 'SOUNDCLOUD', 'INSTAGRAM')),
  original_url TEXT NOT NULL,
  embed_url TEXT NOT NULL,
  title VARCHAR(160) NOT NULL,
  transcript_url TEXT,
  description TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'MEDIA_UNAVAILABLE')),
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_profile_embeds_seller
  ON profile_embeds(seller_id, sort_order, created_at);

CREATE TABLE IF NOT EXISTS slug_redirects (
  old_slug TEXT PRIMARY KEY,
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  new_slug TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_slug_redirects_expires
  ON slug_redirects(expires_at);

CREATE TABLE IF NOT EXISTS profile_pending_edits (
  edit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  proposed_payload JSONB NOT NULL,
  flag_reasons TEXT[] NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

ALTER TABLE media_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_embeds ENABLE ROW LEVEL SECURITY;
ALTER TABLE slug_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE profile_pending_edits ENABLE ROW LEVEL SECURITY;
