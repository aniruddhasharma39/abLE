# ADR-004: PostgreSQL 18, Knex Query Builder, and UUIDv7 Keys

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `FR-BND-04`, `NFR-SEC-11`, Section `7`

## Decision

Use **PostgreSQL 18** with **Knex** (query builder + migrations + seeds, not an ORM) and **UUIDv7** primary keys (`uuid` package `v7()` and/or Postgres 18 `uuidv7()`).

## Reason

1. Knex executes parameterized queries by default (`NFR-SEC-11`), avoids heavy ORM magic/hydration overhead, and provides deterministic versioned migrations and seeds (`npm run db:migrate`, `npm run db:seed`).
2. `knex.transaction(...)` gives exact transactional boundaries for same-transaction audit logging (`SA-05`) and atomic two-way contact reveals (`FR-INQ-06`).
3. Raw SQL remains seamlessly accessible for `tsvector` FTS, `pg_trgm` indexes, triggers, and `audit_logs` privilege enforcement.
4. UUIDv7 (`Section 7`) preserves B-tree locality while remaining globally unique.

## Tradeoffs & Mitigations

- **Local PostgreSQL version variance across contributors:** Older PostgreSQL majors differ in `uuidv7()` and FTS features.  
  _Mitigation:_ Standardize all contributors and CI on **PostgreSQL major 18** with `pg_trgm` via `npm run db:setup` (`README.md`).
