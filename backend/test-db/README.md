# `backend/test-db/`

- **Purpose:** Live PostgreSQL 18 integration tests verifying Knex migrations, triggers (`audit_logs` append-only, `users.role` immutability), and ACID transactions (`SA-05`).
- **SRS IDs:** `SA-05`, `DM-USR`, `DM-AUD`, `FR-AUD-01`, `FR-AUD-02`, `FR-ONB-01..04`, `FR-AUTH-01..09`.
- **Rules:** Runs via `npm run test:db` against an isolated `able_test` database (`TEST_DATABASE_URL`).
