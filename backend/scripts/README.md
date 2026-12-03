# `backend/scripts/`

- **Purpose:** Database and operational utility scripts executed via `npm run db:setup` (local PostgreSQL 18 initialization and `pg_trgm` enablement).
- **SRS IDs:** `ADR-004`, `ADR-005`, `AM-05`.
- **Rules:** Scripts must be idempotent and read connection settings from `.env` / environment variables without hardcoding secrets.
