-- Phase 6: Inquiries, Contact Reveals, SellerBlocks, Notification Preferences
-- SRS 3.3, 7.5, 7.8, FR-INQ-01..13, FR-PRIV-05..10, IF-NOT-01..05

CREATE TYPE inquiry_state AS ENUM ('SUBMITTED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REPORTED');
CREATE TYPE need_type AS ENUM ('INDIVIDUAL', 'CORPORATE');

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS inquiry_suspended_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS inquiry_suspended_reason TEXT;

CREATE TABLE IF NOT EXISTS inquiries (
  inquiry_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  buyer_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  listing_id UUID REFERENCES listings(listing_id) ON DELETE SET NULL,
  need_type need_type NOT NULL,
  quantity INT CHECK (quantity IS NULL OR quantity >= 1),
  event_date DATE,
  location_city TEXT NOT NULL,
  location_state TEXT NOT NULL,
  budget_inr NUMERIC(12, 2),
  message TEXT NOT NULL,
  preferred_channel TEXT NOT NULL CHECK (preferred_channel IN ('phone', 'email', 'whatsapp')),
  org_name TEXT,
  designation TEXT,
  gstin TEXT,
  buyer_contact_snapshot_enc TEXT NOT NULL,
  state inquiry_state NOT NULL DEFAULT 'SUBMITTED',
  decline_reason TEXT,
  declined_undo_until TIMESTAMPTZ,
  resubmitted_from_id UUID REFERENCES inquiries(inquiry_id),
  resubmit_count INT NOT NULL DEFAULT 0,
  revealed_channels TEXT[] NOT NULL DEFAULT '{}',
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  responded_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days'),
  contact_revealed_at TIMESTAMPTZ,
  reveal_access_until TIMESTAMPTZ,
  day2_reminded_at TIMESTAMPTZ,
  day5_reminded_at TIMESTAMPTZ,
  anonymized_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_inquiries_buyer_submitted ON inquiries(buyer_id, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_inquiries_seller_state ON inquiries(seller_id, state, submitted_at DESC);
CREATE INDEX IF NOT EXISTS idx_inquiries_expires ON inquiries(state, expires_at);

CREATE TABLE IF NOT EXISTS seller_blocks (
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (seller_id, buyer_id)
);

CREATE TABLE IF NOT EXISTS contact_reveal_events (
  reveal_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inquiry_id UUID NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
  buyer_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  channels TEXT[] NOT NULL DEFAULT '{}',
  revealed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revoked_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_reveal_events_buyer_time ON contact_reveal_events(buyer_id, revealed_at DESC);
CREATE INDEX IF NOT EXISTS idx_reveal_events_seller_time ON contact_reveal_events(seller_id, revealed_at DESC);

CREATE TABLE IF NOT EXISTS notification_preferences (
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  email_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  sms_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, event)
);

ALTER TABLE inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE seller_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE contact_reveal_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
