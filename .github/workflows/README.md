# `.github/workflows/`

- **Purpose:** GitHub Actions CI definitions (`ci.yml`) running install, lint, format check, build, unit tests, and Playwright/`axe-core` accessibility verification.
- **SRS IDs:** `NFR-MNT-01`, `NFR-ACC-01`, `RK-22`.
- **Rules:** Pin Node.js via `.nvmrc` with npm caching; use a `postgres:18` service container wherever database integration tests run.
