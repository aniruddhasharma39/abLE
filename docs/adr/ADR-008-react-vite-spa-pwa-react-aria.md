# ADR-008: React 19 + Vite SPA/PWA, React Aria, Tailwind v4, and Cache Isolation

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-01`, `AM-05`, `FR-SRCH-06`, `FR-PRIV-06`, `NFR-ACC-01..06`, `NFR-SEC-03`

## Decision

Build `@divyang/frontend` as a **React 19 + Vite** Single Page Application (SPA) enhanced with **`vite-plugin-pwa`**, **`react-aria-components`**, **Tailwind CSS v4**, **`react-hook-form` + `zod`**, and **`react-intl`** (ICU message format, `en` + `hi`).

## Reason

1. **SPA over Next.js:** Guests only view public card summaries and full Seller profiles sit behind authentication (`FR-SRCH-06`), minimizing SSR/SEO value while avoiding a Node SSR server.
2. **One codebase PWA (`AM-01`):** Installable web manifest and app-shell service worker without native mobile app stores.
3. **Accessibility first:** `react-aria-components` delivers tested keyboard navigation, focus management, and ARIA semantics aligned with WCAG 2.2 AA (`NFR-ACC-01..04`).
4. **Multilingual readiness (`NFR-ACC-06`):** `react-intl` externalizes every string into ICU JSON catalogs (`en.json`, `hi.json`), paired with self-hosted Devanagari fonts and zero hard-coded text.

## Tradeoffs & Mitigations

- **Service Worker caching could leak private data (`FR-PRIV-06`, `NFR-SEC-03`):**  
  _Mitigation:_ Configure Workbox to precache the **static app shell only**, explicitly exclude `/api/**` from Service Worker navigation fallback (`navigateFallbackDenylist: [/^\/api\//]`) and runtime caching, never cache signed URLs, and enforce `Cache-Control: no-store` on all private, contact, and UDID endpoints.
- **Bundle budget (`NFR-PERF-06` <= 200 KB gzip/route):**  
  _Mitigation:_ Code-split Admin console, Seller editor, and feature routes via `React.lazy`.
