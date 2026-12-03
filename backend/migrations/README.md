# `backend/migrations/`

- **Purpose:** Versioned Knex database migrations (PostgreSQL 18, UUIDv7 primary keys, `tsvector`/`pg_trgm` indexes, append-only `audit_logs` triggers/grants).
- **SRS IDs:** `DM-USR`, `DM-SLP`, `DM-UDV`, `DM-LST`, `DM-INQ`, `DM-RPT`, `DM-AUD`, `FR-BND-04`, `SA-05`.
- **Rules:** Never add `Order`, `Payment`, or `Invoice` tables (`FR-BND-04`). Schema migrations begin in Phase 1a; Phase 0 contains no migrations.
