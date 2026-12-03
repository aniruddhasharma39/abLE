# ADR-007: Transactional Append-Only Audit Log Enforcement

- **Status:** Accepted
- **SRS / Amendment IDs:** `SA-05`, `NFR-AUD-01`, `FR-AUD-01`, `FR-AUD-02`, `DM-AUD`

## Decision

Enforce `audit_logs` immutability and transactional atomicity through four coordinated mechanisms:

1. **Same-transaction writes:** `auditLogger.log(trx, entry)` executes inside the caller's active `knex.transaction`; if the audit insert fails, the entire business transaction rolls back (`SA-05`, `NFR-AUD-01`).
2. **PostgreSQL `BEFORE UPDATE OR DELETE` trigger:** Raises an exception unconditionally on any attempted row modification or deletion, blocking mutation even within the application's transaction.
3. **Least-privilege DB grants:** `REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs` from the application database role (`INSERT` and `SELECT` only per `DM-AUD`).
4. **Dedicated read-only audit role:** SuperAdmin log search (`FR-AUD-03`) queries through a read-only `audit_reader` role (`SELECT` only).

## Reason

Two separate DB connections cannot share one ACID transaction (`SA-05`), yet `DM-AUD` requires write-once storage (`FR-AUD-02`). Combining same-transaction `INSERT`s with a `BEFORE UPDATE OR DELETE` trigger + `REVOKE` enforces both requirements cleanly in PostgreSQL without breaking transaction atomicity.

## Tradeoffs & Mitigations

- **Cryptographic hash-chain computation/verification (`prev_entry_hash`, `entry_hash`) is deferred to Phase 2:**  
  _Mitigation:_ All `DM-AUD` columns (`audit_id` monotonic `bigint`, `occurred_at`, `actor_id`, `on_behalf_of_id`, `actor_role`, `action`, `target_type`, `target_id`, `before_hash`, `after_hash`, `prev_entry_hash`, `entry_hash`, `ip_address`, `request_id`, `user_agent`) are created from Phase 1a so enabling hash chaining in Phase 2 requires zero schema breaking changes.
