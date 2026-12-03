# `frontend/src/pwa/`

- **Purpose:** PWA registration helper and cache-safety configuration (`vite-plugin-pwa`).
- **SRS IDs:** `AM-01`, `AM-05`, `FR-PRIV-06`, `NFR-SEC-03`.
- **Rules:** Cache static app shell assets ONLY. Never cache `/api/**` routes, gated contacts, or signed UDID URLs (`ADR-008`). No push notifications (`AM-01`).
