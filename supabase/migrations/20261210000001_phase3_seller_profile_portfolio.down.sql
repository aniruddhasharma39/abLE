DROP TABLE IF EXISTS profile_pending_edits;
DROP TABLE IF EXISTS slug_redirects;
DROP TABLE IF EXISTS profile_embeds;

ALTER TABLE seller_profiles
  DROP COLUMN IF EXISTS slug_changed_at,
  DROP COLUMN IF EXISTS reveal_channels,
  DROP COLUMN IF EXISTS contact_whatsapp_enc,
  DROP COLUMN IF EXISTS contact_email_enc,
  DROP COLUMN IF EXISTS contact_phone_enc,
  DROP COLUMN IF EXISTS photo_id,
  DROP COLUMN IF EXISTS cover_image_id,
  DROP COLUMN IF EXISTS years_experience,
  DROP COLUMN IF EXISTS specialization_tags,
  DROP COLUMN IF EXISTS bio,
  DROP COLUMN IF EXISTS headline;

DROP TABLE IF EXISTS media_assets;
