# `backend/src/common/audit/`

- **Purpose:** Same-transaction append-only audit logger and read-only SuperAdmin log query helper.
- **SRS IDs:** `SA-05`, `NFR-AUD-01`, `FR-AUD-01`, `FR-AUD-02`, `FR-AUD-03`, `DM-AUD`.
- **Rules:** Always execute inserts inside the caller's active `knex.transaction` (`ADR-007`). Never update or delete rows; rely on `BEFORE UPDATE OR DELETE` trigger, `REVOKE` on the app role, and read-only audit role.
