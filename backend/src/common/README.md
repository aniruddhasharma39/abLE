# `backend/src/common/`

- **Purpose:** Cross-cutting platform infrastructure shared by the six domain modules (`audit`, `notifications`, `scheduler`, `rbac`, `rate-limit`).
- **SRS IDs:** `SA-01`, `SA-04`, `SA-05`, `FR-AUTH-06`, `FR-AUTH-09`, `FR-AUD-01..03`, `IF-NOT-01..05`, `NFR-AUD-01`.
- **Rules:** Keep domain business rules inside `modules/`; `common/` provides reusable transactional/enforcement primitives only. Phase 0 contains empty skeletons only.
