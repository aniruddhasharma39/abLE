# `backend/src/`

- **Purpose:** Application source root containing Fastify assembly (`app.js`), HTTP entrypoint (`server.js`), schema-validated `config/`, domain `modules/`, `common/` cross-cutting helpers, and `providers/` adapters.
- **SRS IDs:** `SA-01..06`, `NFR-MNT-01`, `FR-*`.
- **Rules:** Modules communicate through explicit service/module interfaces, never bypassing RBAC or audit transaction rules. Phase 0 provides `/health` liveness and empty plugin skeletons only.
