# `backend/src/modules/`

- **Purpose:** The six domain service plugins mirroring SRS Section 3.1.
- **SRS IDs:** Section `3.1`, `SA-01`, `FR-*`, `DM-*`.
- **Rules:** Each module is an isolated Fastify plugin registering its own schemas and routes. Do not cross-import private internals across modules; re-check RBAC inside the owning module (`SA-01`). Phase 0 plugins are empty skeletons only.
