# `backend/test/`

- **Purpose:** Vitest unit, schema/DTO privacy contract, RBAC matrix, and Fastify route tests.
- **SRS IDs:** `NFR-MNT-01`, `FR-AUTH-09`, `FR-PRIV-03`, `FR-PRIV-06`, `FR-UDID-13`.
- **Rules:** Every Phase 1+ listing/profile route test MUST assert that `MASKED` price and `GATED` contact payloads contain zero leaked price or contact attributes (`ADR-003`). Phase 0 tests `/health`, OpenAPI generation, and env schema validation only.
