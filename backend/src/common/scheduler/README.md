# `backend/src/common/scheduler/`

- **Purpose:** PostgreSQL-backed `pg-boss` job scheduler (UDID expiry, inquiry expiry/reminders, anonymization, broken-embed checks).
- **SRS IDs:** `FR-UDID-10`, `FR-UDID-12`, `FR-INQ-07`, `FR-INQ-12`, `IF-MED-05`, `NFR-SEC-08`.
- **Rules:** Isolate `pg-boss` metadata in its own `pgboss` schema (`ADR-006`). Keep job handlers idempotent.
