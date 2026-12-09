-- Reversible rollback for Phase 2
DROP TABLE IF EXISTS notifications;
DROP TABLE IF EXISTS admin_flags;
DROP TABLE IF EXISTS udid_verifications;
DROP TYPE IF EXISTS udid_verification_status;
DROP TYPE IF EXISTS udid_validity_type;
DROP TYPE IF EXISTS udid_document_type;
