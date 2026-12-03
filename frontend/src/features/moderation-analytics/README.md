# `frontend/src/features/moderation-analytics/`

- **Purpose:** Report modal and code-split Admin Moderation, User Management, and Analytics Dashboard UI.
- **SRS IDs:** `FR-MOD-01..05`, `FR-ADM-01..04`, `NFR-PERF-06`.
- **Rules:** Lazy-load Admin bundle (`NFR-PERF-06`); every chart has a keyboard-accessible data table and non-PII CSV export (`FR-ADM-03`).
