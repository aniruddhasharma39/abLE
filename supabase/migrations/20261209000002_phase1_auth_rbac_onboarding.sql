-- Phase 1: Auth, RBAC, Onboarding, AuditLogs, ConsentRecords
-- SRS 7.1, 7.2, 7.7, 7.8

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS state TEXT,
  ADD COLUMN IF NOT EXISTS dob DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT;

CREATE TYPE verification_state AS ENUM (
  'DRAFT',
  'PENDING_VERIFICATION',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
  'UDID_EXPIRED'
);

CREATE TYPE availability_status AS ENUM (
  'AVAILABLE',
  'LIMITED',
  'NOT_TAKING_ORDERS'
);

CREATE TYPE contact_visibility AS ENUM (
  'PUBLIC_TO_LOGGED_IN',
  'GATED'
);

-- SRS 7.2 SellerProfiles (Draft + managed_by fields for Phase 1)
CREATE TABLE IF NOT EXISTS seller_profiles (
  seller_id UUID PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  verification_state verification_state NOT NULL DEFAULT 'DRAFT',
  slug TEXT UNIQUE,
  city TEXT,
  state TEXT,
  availability_status availability_status NOT NULL DEFAULT 'AVAILABLE',
  contact_visibility contact_visibility NOT NULL DEFAULT 'GATED',
  managed_by_flag BOOLEAN NOT NULL DEFAULT FALSE,
  manager_name TEXT,
  manager_relation TEXT,
  manager_mobile TEXT,
  manager_consent_at TIMESTAMPTZ,
  manager_disclosed_publicly BOOLEAN NOT NULL DEFAULT FALSE,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SRS 7.7 AuditLogs (append-only, hash-chained)
CREATE TABLE IF NOT EXISTS audit_logs (
  audit_id BIGSERIAL PRIMARY KEY,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  actor_id UUID REFERENCES users(user_id),
  on_behalf_of_id UUID REFERENCES users(user_id),
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  before_hash TEXT NOT NULL,
  after_hash TEXT NOT NULL,
  prev_entry_hash TEXT NOT NULL,
  entry_hash TEXT NOT NULL,
  ip_address TEXT,
  request_id TEXT,
  user_agent TEXT
);

-- Prevent UPDATE/DELETE on audit_logs (append-only)
CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
CREATE TRIGGER audit_logs_no_update
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION prevent_audit_mutation();

-- SRS 7.8 ConsentRecords
CREATE TYPE consent_purpose AS ENUM ('ACCOUNT', 'VERIFICATION', 'NOTIFICATIONS');

CREATE TABLE IF NOT EXISTS consent_records (
  consent_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  purpose consent_purpose NOT NULL,
  notice_version TEXT NOT NULL,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  withdrawn_at TIMESTAMPTZ,
  ip_address TEXT
);

-- Auth support tables
CREATE TABLE IF NOT EXISTS otp_challenges (
  challenge_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  target TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts SMALLINT NOT NULL DEFAULT 0,
  locked_until TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS refresh_tokens (
  token_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  replaced_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS password_resets (
  reset_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS login_attempts (
  attempt_id BIGSERIAL PRIMARY KEY,
  account_key TEXT NOT NULL,
  ip_address TEXT NOT NULL,
  succeeded BOOLEAN NOT NULL,
  attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_login_attempts_acct_time ON login_attempts(account_key, attempted_at);
CREATE INDEX IF NOT EXISTS idx_login_attempts_ip_time ON login_attempts(ip_address, attempted_at);

ALTER TABLE seller_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE consent_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE otp_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE refresh_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE password_resets ENABLE ROW LEVEL SECURITY;
ALTER TABLE login_attempts ENABLE ROW LEVEL SECURITY;
