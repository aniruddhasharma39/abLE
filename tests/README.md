# `tests/` (`@divyang/tests`)

- **Purpose:** Isolated Playwright end-to-end (`e2e/`) and `axe-core` accessibility (`a11y/`) verification workspace.
- **SRS IDs:** `NFR-ACC-01..03`, `FR-ONB-06`, `FR-SRCH-05`, `RK-22`, `ACC-T1`, `ACC-T2`.
- **Rules:** Keep browser/Playwright dependencies isolated here (`@divyang/tests`). Every UI PR must pass `0` critical or serious `axe-core` violations (`NFR-ACC-01`).
