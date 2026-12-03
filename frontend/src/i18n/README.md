# `frontend/src/i18n/`

- **Purpose:** Externalized ICU message format catalogs (`en.json`, `hi.json`) and locale/font configuration for `react-intl`.
- **SRS IDs:** `IF-UI-07`, `NFR-ACC-06`, `NFR-ACC-07`, `RK-23`.
- **Rules:** Zero hard-coded UI copy in JSX; every visible string must exist in both `en.json` and `hi.json`; adding a new Indian language in `NFR-ACC-07` must require zero component code changes.
