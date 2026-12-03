# `frontend/src/`

- **Purpose:** Source root for the React 19 + Tailwind v4 + React Aria PWA.
- **SRS IDs:** `IF-UI-*`, `NFR-ACC-*`, `FR-BND-03`, `FR-*` UI layers.
- **Rules:** Keep route splits clean (`React.lazy` for heavy/Admin routes per `NFR-PERF-06`), enforce `jsx-a11y`, and keep all text in `src/i18n/`. Phase 0 contains an accessible empty shell only.
