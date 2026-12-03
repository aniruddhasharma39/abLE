# Technology Stack (`docs/TECH-STACK.md`)

This document captures the adopted `AM-05` stack (updated for npm workspaces and local PostgreSQL development without Docker in Phase 0) and why each choice was made.

## 1. Runtime & Language

- **Node.js `>= 24`** (pinned via `.nvmrc` to `24`): Active LTS runtime with native `fetch`, `crypto`, and modern ESM support.
- **Plain JavaScript (ESM) — NO TypeScript**: Faster iteration and zero compile overhead (`type: "module"` across all workspaces). Mitigated by strict ESLint rules (`import/no-extraneous-dependencies`, `no-undef`, `eslint-plugin-jsx-a11y`) and Fastify JSON Schema validation at all API boundaries (`ADR-002`).

## 2. Monorepo & Package Management

- **npm Workspaces + Turborepo (`turbo` v2.x)**: Single repository holding `@divyang/shared`, `@divyang/backend`, `@divyang/frontend`, and `@divyang/tests`. One repo keeps the SRS, API schemas, and shared limits/state machines synchronized (`ADR-001`). Turborepo runs `build`, `lint`, `test`, and `dev` tasks across packages in dependency order with caching.
- **Workspaces isolation**: `backend` and `frontend` depend on `"@divyang/shared": "*"` and import via `@divyang/shared` only (never relative paths across package boundaries). ESLint enforces `import/no-extraneous-dependencies` to neutralize npm hoisting.

## 3. Backend (`@divyang/backend`)

- **Fastify (REST/JSON)**:
  1. Automatic JSON Schema request validation (`Ajv`) rejects invalid inputs before handlers run.
  2. `@fastify/swagger` + `@fastify/swagger-ui` generate live OpenAPI 3.x documentation directly from route schemas (`NFR-MNT-01`).
  3. **Response schema whitelists + explicit DTO projection**: Per-audience response schemas strip undeclared attributes at serialization time, AND handlers explicitly omit `MASKED` price fields and `GATED` contact fields before serialization (`FR-PRIV-03`, `FR-PRIV-06`, `ADR-003`).
- **Modular Monolith**: Each of the six SRS Section 3.1 services (`identity-consent`, `seller-verification`, `profile-catalogue`, `search-discovery`, `inquiry-visibility`, `moderation-analytics`) is an isolated Fastify plugin with its own routes, schemas, and service boundary.
- **Auth & Security**: `@fastify/jwt` (short-lived access tokens `<= 15 min` + rotating refresh tokens `<= 30 days`), `argon2` (`Argon2id`) password hashing (`FR-AUTH-01`, `FR-AUTH-04`), `@fastify/helmet` security headers (`NFR-SEC-11`), and schema-validated environment config (`Ajv`).

## 4. Database, Search & Background Jobs

- **PostgreSQL 18 + Knex**: Parameterized SQL queries (`NFR-SEC-11`), versioned migrations (`npm run db:migrate`), explicit transactions (`knex.transaction`) for same-transaction audit log writes (`SA-05`, `ADR-007`) and atomic two-way contact reveals (`FR-INQ-06`), and UUIDv7 primary keys (`ADR-004`).
- **Search (`SearchService` interface)**: PostgreSQL Full-Text Search (`tsvector`) + `pg_trgm` trigram matching in v1 (`ADR-005`), abstracted behind a `SearchService` interface for future extraction if scale demands.
- **No Redis**: PostgreSQL covers prototype and Year-1 scale via `pg-boss` (scheduled jobs for UDID expiry, inquiry expiry, reminders), DB-backed session revocation (`<= 60 s` per `FR-AUTH-04`), and an in-memory `RateLimiter` behind an interface (`ADR-006`).

## 5. Frontend (`@divyang/frontend`)

- **React 19 + Vite SPA (not Next.js)**: Guests browse listing cards only and full profiles sit behind login (`FR-SRCH-06`), so SSR/SEO adds minimal value compared to a fast accessible SPA (`ADR-008`).
- **UI & Accessibility**: `react-aria-components` (WCAG 2.2 keyboard/focus/ARIA primitives), **Tailwind CSS v4**, `react-hook-form` + `zod` form validation, and `react-intl` (ICU message format with English `en` and Hindi `hi` externalized catalogs + self-hosted Devanagari fonts per `NFR-ACC-06`).
- **PWA (`vite-plugin-pwa`)**: Installable manifest and static app-shell caching ONLY. `/api/**` and signed URLs are excluded from Service Worker caching (`FR-PRIV-06`, `NFR-SEC-03`). No push notifications (`AM-01`).

## 6. Pluggable Providers & Local Execution

- **Providers behind interfaces** (`backend/src/providers/`): `SmsProvider`, `EmailProvider` (dev adapter logs to console — no mail catcher), `StorageProvider` (private UDID root separate from public media root on local disk in v1, S3-compatible later per `SA-02`), `MalwareScanner` (stub in prototype), and `UdidVerifier` (manual Admin implementation in v1 per `AM-02`).
- **Containerization Deferred**: Docker and automated deployment pipelines are **PLANNED, NOT IMPLEMENTED** (`docs/DEPLOYMENT-PLAN.md`, `docs/DEFERRED.md`). Local development runs raw on Node.js against a local PostgreSQL 18 instance with `pg_trgm` (`ADR-009`).

## 7. Quality & Testing

- **Vitest** (+ React Testing Library + `jsdom`) for unit, schema/DTO contract, and API route tests (`NFR-MNT-01`).
- **Playwright + `@axe-core/playwright`** in dedicated `@divyang/tests` workspace for E2E flows and automated accessibility scans (`NFR-ACC-01`).
- **ESLint + Prettier** across all workspaces and **GitHub Actions CI** (with PostgreSQL 18 service container when database tests are active).
