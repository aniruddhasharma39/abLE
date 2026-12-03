# `frontend/src/routes/`

- **Purpose:** Top-level React Router definitions and role/session route guards (Guest, Buyer, Seller, code-split Admin area).
- **SRS IDs:** `FR-ONB-01`, `FR-AUTH-09`, `FR-ADM-04`, `NFR-PERF-06`.
- **Rules:** Route guards are UX conveniences only; true authorization is always enforced server-side (`SA-01`, `FR-AUTH-09`). Phase 0 exports an empty shell route table only.
