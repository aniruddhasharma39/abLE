DROP TABLE IF EXISTS notification_preferences;
DROP TABLE IF EXISTS contact_reveal_events;
DROP TABLE IF EXISTS seller_blocks;
DROP TABLE IF EXISTS inquiries;

ALTER TABLE users
  DROP COLUMN IF EXISTS inquiry_suspended_reason,
  DROP COLUMN IF EXISTS inquiry_suspended_until;

DROP TYPE IF EXISTS need_type;
DROP TYPE IF EXISTS inquiry_state;
