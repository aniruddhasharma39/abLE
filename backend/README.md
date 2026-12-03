# `backend/` (`@divyang/backend`)

- **Purpose:** Fastify REST/JSON modular monolith housing all business logic, RBAC enforcement, transactional audit logging, database migrations, and provider adapters.
- **SRS IDs:** `SA-01..06`, `FR-BND-01..04`, `FR-AUTH-*`, `FR-ONB-*`, `FR-UDID-*`, `FR-PROF-*`, `FR-CAT-*`, `FR-PRIV-*`, `FR-SRCH-*`, `FR-INQ-*`, `FR-MOD-*`, `FR-ADM-*`, `FR-AUD-*`, `IF-MED-*`, `IF-NOT-*`, `NFR-SEC-*`, `NFR-AUD-01`, `DM-*`.
- **Rules:**
  - Every route MUST declare JSON request and per-audience response schemas (`NFR-MNT-01`, `ADR-003`).
  - Handlers MUST explicitly project DTOs to strip `MASKED` prices (`FR-PRIV-03`), `GATED` contacts (`FR-PRIV-06`), and UDID data (`FR-UDID-13`).
  - Import shared constants/enums/state machines strictly from `@divyang/shared` (never relative paths outside `backend/`).
  - Never expose UDID files via static paths (`SA-02`); never create `Order`, `Payment`, or `Invoice` models (`FR-BND-04`).
