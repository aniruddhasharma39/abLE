# `shared/` (`@divyang/shared`)

- **Purpose:** Plain shared constants, enums, and state-machine definitions imported by both `@divyang/backend` and `@divyang/frontend` so limits and transition rules never disagree.
- **SRS IDs:** `FR-PROF-01..03`, `FR-CAT-01..04`, `FR-PRIV-01..04`, `FR-INQ-02`, `FR-MOD-01`, Sections `3.2`, `3.3`, `4.0`, `7.1..7.8`.
- **Rules:** Constants and definitions ONLY — NO runtime business logic, NO DB/HTTP imports, NO framework dependencies. Every consumer imports from `@divyang/shared`, never via relative paths across workspace boundaries.
