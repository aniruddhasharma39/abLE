-- Phase 2: UDIDVerifications (SRS 7.3), AdminFlags, Notifications (SRS 7.8)

CREATE TYPE udid_document_type AS ENUM ('UDID_CARD', 'DISABILITY_CERTIFICATE');
CREATE TYPE udid_validity_type AS ENUM ('PERMANENT', 'TEMPORARY');
CREATE TYPE udid_verification_status AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE IF NOT EXISTS udid_verifications (
  verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seller_id UUID NOT NULL REFERENCES seller_profiles(seller_id) ON DELETE CASCADE,
  attempt_no INT NOT NULL DEFAULT 1,
  prior_verification_id UUID REFERENCES udid_verifications(verification_id),
  udid_number_enc TEXT NOT NULL,
  udid_number_hash TEXT NOT NULL,
  certificate_only BOOLEAN NOT NULL DEFAULT FALSE,
  document_type udid_document_type NOT NULL,
  document_object_key TEXT NOT NULL,
  validity_type udid_validity_type NOT NULL,
  valid_until DATE,
  precheck_result JSONB NOT NULL DEFAULT '{}'::jsonb,
  status udid_verification_status NOT NULL DEFAULT 'SUBMITTED',
  reviewer_id UUID REFERENCES users(user_id),
  decision_reason_code TEXT,
  decision_note TEXT,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ,
  escalated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for Admin queue sorted oldest first (<2s for 1,000 items)
CREATE INDEX IF NOT EXISTS idx_udid_verif_status_submitted
  ON udid_verifications(status, submitted_at ASC);
CREATE INDEX IF NOT EXISTS idx_udid_verif_hash
  ON udid_verifications(udid_number_hash);
CREATE INDEX IF NOT EXISTS idx_udid_verif_seller
  ON udid_verifications(seller_id, submitted_at DESC);

CREATE TABLE IF NOT EXISTS admin_flags (
  flag_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  flag_type TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS notifications (
  notification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SENT',
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE udid_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE admin_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE notifications ENABLE ROW LEVEL SECURITY;
