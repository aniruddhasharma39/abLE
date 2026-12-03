# `tests/a11y/`

- **Purpose:** Automated WCAG 2.1/2.2 AA (`@axe-core/playwright`) and keyboard-only flow checks (`ACC-T1`, `ACC-T2`).
- **SRS IDs:** `NFR-ACC-01`, `NFR-ACC-03`, `FR-ONB-06`, `IF-UI-01..08`, `RK-22`.
- **Rules:** Fail the build on any critical or serious `axe-core` violation (`NFR-ACC-01`).
