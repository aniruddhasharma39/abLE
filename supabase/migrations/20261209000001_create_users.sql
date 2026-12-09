-- SRS 7.1 Users (DM-USR)
CREATE TYPE user_role AS ENUM ('ADMIN', 'SELLER', 'BUYER');
CREATE TYPE buyer_type AS ENUM ('INDIVIDUAL', 'CORPORATE');
CREATE TYPE account_status AS ENUM ('ACTIVE', 'SUSPENDED', 'REMOVED');
CREATE TYPE preferred_language AS ENUM ('en', 'hi');

CREATE TABLE IF NOT EXISTS users (
  user_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role user_role NOT NULL,
  email TEXT UNIQUE,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  mobile TEXT UNIQUE,
  mobile_verified BOOLEAN NOT NULL DEFAULT FALSE,
  password_hash TEXT,
  display_name VARCHAR(100) NOT NULL,
  buyer_type buyer_type,
  org_name TEXT,
  gstin TEXT,
  designation TEXT,
  account_status account_status NOT NULL DEFAULT 'ACTIVE',
  preferred_language preferred_language NOT NULL DEFAULT 'en',
  mfa_secret_enc TEXT,
  consent_version TEXT,
  consent_at TIMESTAMPTZ,
  last_login_at TIMESTAMPTZ,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enable RLS with no anon/authenticated policies so direct Supabase Data API cannot read app tables.
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
