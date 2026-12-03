# `frontend/` (`@divyang/frontend`)

- **Purpose:** React 19 + Vite Single Page Application (SPA) and installable PWA serving Guest, Buyer, Seller, and Admin routes in English and Hindi.
- **SRS IDs:** `AM-01`, `AM-05`, `IF-UI-01..12`, `NFR-ACC-01..10`, `FR-BND-03`, `FR-SRCH-05..06`, `FR-PRIV-11`, `FR-INQ-13`.
- **Rules:**
  - Zero hard-coded UI strings: externalize all copy to `src/i18n/en.json` and `hi.json` (`react-intl`, `NFR-ACC-06`).
  - Accessibility is P0: WCAG 2.2 AA, keyboard-first, React Aria primitives, `eslint-plugin-jsx-a11y`, status never by colour alone.
  - Service Worker (`vite-plugin-pwa`) caches static app shell ONLY; exclude `/api/**` and never cache signed URLs or gated contact data (`ADR-008`).
  - Import shared constants/enums/state machines strictly from `@divyang/shared` (`ADR-001`).
