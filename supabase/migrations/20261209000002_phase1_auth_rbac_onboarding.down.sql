-- Reversible rollback for Phase 1
DROP TABLE IF EXISTS login_attempts;
DROP TABLE IF EXISTS password_resets;
DROP TABLE IF EXISTS refresh_tokens;
DROP TABLE IF EXISTS otp_challenges;
DROP TABLE IF EXISTS consent_records;
DROP TYPE IF EXISTS consent_purpose;
DROP TRIGGER IF EXISTS audit_logs_no_update ON audit_logs;
DROP FUNCTION IF EXISTS prevent_audit_mutation();
DROP TABLE IF EXISTS audit_logs;
DROP TABLE IF EXISTS seller_profiles;
DROP TYPE IF EXISTS contact_visibility;
DROP TYPE IF EXISTS availability_status;
DROP TYPE IF EXISTS verification_state;

ALTER TABLE users
  DROP COLUMN IF EXISTS gender,
  DROP COLUMN IF EXISTS dob,
  DROP COLUMN IF EXISTS state,
  DROP COLUMN IF EXISTS city;
