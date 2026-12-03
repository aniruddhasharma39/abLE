# `frontend/src/features/`

- **Purpose:** Domain feature modules mirroring the six backend modules (`identity-consent`, `seller-verification`, `profile-catalogue`, `search-discovery`, `inquiry-visibility`, `moderation-analytics`).
- **SRS IDs:** `FR-*`, `IF-UI-*`, `NFR-ACC-*`.
- **Rules:** Keep feature UI state scoped inside its module; import shared enums/limits from `@divyang/shared`; never hardcode strings outside `src/i18n/`. Phase 0 contains empty module skeletons only.
