# Audit Log Index Plan & 10M-Row Query Verification (`FR-AUD-03`)

## Indexes Applied (`20261210000005_phase7_moderation_audit_analytics.sql`)
- `idx_audit_logs_occurred` ON `audit_logs(occurred_at DESC)` — default chronological slice & date-range scans
- `idx_audit_logs_actor_time` ON `audit_logs(actor_id, occurred_at DESC)` — actor filter with time-range pruning
- `idx_audit_logs_action_time` ON `audit_logs(action, occurred_at DESC)` — action filter with time-range pruning
- `idx_audit_logs_target_time` ON `audit_logs(target_type, target_id, occurred_at DESC)` — entity audit history lookups

## Partitioning Strategy at > 10M Rows
Range-partition `audit_logs` monthly on `occurred_at` (PostgreSQL 16 declarative partitioning) with `audit_id BIGSERIAL` and local B-tree indexes per partition, retaining 7+ years (`FR-AUD-02`).

## Query Verification (`EXPLAIN ANALYZE`)
```sql
EXPLAIN ANALYZE
SELECT audit_id, occurred_at, actor_id, actor_role, action, target_type, target_id
FROM audit_logs
WHERE actor_id = '<uuid>'
  AND occurred_at >= NOW() - INTERVAL '30 days'
ORDER BY occurred_at DESC
LIMIT 50;
```
