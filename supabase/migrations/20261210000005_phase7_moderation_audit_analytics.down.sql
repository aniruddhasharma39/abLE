DROP INDEX IF EXISTS idx_audit_logs_target_time;
DROP INDEX IF EXISTS idx_audit_logs_action_time;
DROP INDEX IF EXISTS idx_audit_logs_actor_time;
DROP INDEX IF EXISTS idx_audit_logs_occurred;

DROP TABLE IF EXISTS user_moderation_history;
DROP TABLE IF EXISTS reports;

ALTER TABLE users DROP COLUMN IF EXISTS admin_scope;

DROP TYPE IF EXISTS report_target_type;
DROP TYPE IF EXISTS report_status;
DROP TYPE IF EXISTS report_priority;
DROP TYPE IF EXISTS admin_scope;
