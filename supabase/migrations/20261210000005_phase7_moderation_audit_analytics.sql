-- Phase 7: Reports, Admin Scopes, Moderation History, Audit Search Indexes
-- SRS 7.6, 7.7, FR-MOD-01..05, FR-ADM-01..04, FR-AUD-01..03

CREATE TYPE admin_scope AS ENUM ('SUPER_ADMIN', 'MODERATOR', 'REVIEWER');
CREATE TYPE report_priority AS ENUM ('P1', 'P2');
CREATE TYPE report_status AS ENUM ('OPEN', 'IN_REVIEW', 'ACTIONED', 'DISMISSED', 'APPEALED');
CREATE TYPE report_target_type AS ENUM ('USER', 'LISTING', 'INQUIRY', 'PROFILE');

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS admin_scope admin_scope DEFAULT 'SUPER_ADMIN';

CREATE TABLE IF NOT EXISTS reports (
  report_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reference_code TEXT NOT NULL UNIQUE,
  reporter_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  target_type report_target_type NOT NULL,
  target_id TEXT NOT NULL,
  reason_code TEXT NOT NULL CHECK (
    reason_code IN (
      'FRAUD',
      'FAKE_DISABILITY_CLAIM',
      'ABUSIVE',
      'INAPPROPRIATE_CONTENT',
      'SPAM',
      'IP_VIOLATION',
      'CHILD_SAFETY',
      'OTHER'
    )
  ),
  note TEXT,
  priority report_priority NOT NULL DEFAULT 'P2',
  status report_status NOT NULL DEFAULT 'OPEN',
  assigned_admin_id UUID REFERENCES users(user_id),
  action_taken TEXT,
  resolution_note TEXT,
  decided_by_admin_id UUID REFERENCES users(user_id),
  appeal_note TEXT,
  appealed_at TIMESTAMPTZ,
  appeal_decided_by_admin_id UUID REFERENCES users(user_id),
  appeal_outcome TEXT,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  first_response_at TIMESTAMPTZ,
  resolved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_reports_queue ON reports(status, priority, opened_at ASC);
CREATE INDEX IF NOT EXISTS idx_reports_target ON reports(target_type, target_id);

CREATE TABLE IF NOT EXISTS user_moderation_history (
  history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES users(user_id),
  action TEXT NOT NULL,
  reason TEXT NOT NULL,
  suspend_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_user_mod_hist_user ON user_moderation_history(user_id, created_at DESC);

-- Audit log search indexes for <= 3 s p95 over 10M entries (FR-AUD-03)
CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred ON audit_logs(occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_time ON audit_logs(actor_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_time ON audit_logs(action, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_time ON audit_logs(target_type, target_id, occurred_at DESC);

ALTER TABLE reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_moderation_history ENABLE ROW LEVEL SECURITY;
