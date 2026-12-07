# Divyang Talent & Enterprise Marketplace Platform

A non-transactional, accessibility-first Progressive Web App (PWA) where verified Divyangjan (persons with disabilities) in India publish portfolios, products, and services, and receive structured inquiries with masked pricing and gated contact reveal.

- **Source of Truth:** [SRS Divyang Talent & Enterprise Marketplace Platform.pdf](docs/SRS%20Divyang%20Talent%20%26%20Enterprise%20Marketplace%20Platform.pdf) (Markdown mirror: [docs/SRS.md](docs/SRS.md))
- **Amendments & Rules:** Read [AGENTS.md](AGENTS.md), [docs/SRS-AMENDMENTS.md](docs/SRS-AMENDMENTS.md), and [docs/INVARIANTS.md](docs/INVARIANTS.md) first.

---

## Prerequisites (Local Development)

- **Node.js:** `>= 24` (pinned to `24` in `.nvmrc`)
- **Package Manager:** `npm` (workspaces + Turborepo)
- **PostgreSQL (Phase 1+ runtime):** **PostgreSQL 18** (same major version across all contributors and CI) with the `pg_trgm` extension available.
  - Note: Containerization / Docker is **PLANNED, NOT IMPLEMENTED** (`docs/DEPLOYMENT-PLAN.md`). Local development runs raw on Node.js against local PostgreSQL.

## Quick Start

```bash
nvm use           # optional if Node 24 is already active
npm install
cp .env.example .env
```

### Verify Phase 0 Skeleton (No Database Required)

```bash
npm run lint
npm run format:check
npm run build
npm test
```

### Database Setup & Local Dev Server (PostgreSQL 18 Showcase)

Ensure your local PostgreSQL 18 service is running and `DATABASE_URL` in `.env` points to it, then run:

```bash
npm run db:setup    # creates the target database and enables pg_trgm
npm run db:migrate  # applies Knex migrations
npm run db:seed     # loads Product/Service categories + non-production Phase 1 demo accounts/listings
npm run dev         # starts backend (:3000) and frontend (:5173) via Turborepo
```

- **Frontend PWA:** `http://localhost:5173`
- **API Liveness & OpenAPI 3.x Docs:** `http://127.0.0.1:3000/health` and `http://127.0.0.1:3000/documentation`

### Demo Showcase Accounts (`npm run db:seed`, Local Non-Production Only)

- **Admin Reviewer:** `reviewer@demo.able.local` / `DemoAdminPass123!`
- **SuperAdmin (`AM-04`):** `superadmin@demo.able.local` / `DemoAdminPass123!`
- **Approved Product Seller (`GATED` contact, Food Products + `MASKED` & `PUBLIC_FIXED` listings):** `artisan@demo.able.local` / `DemoSellerPass123!`
- **Approved Service Seller (`PUBLIC_TO_LOGGED_IN` contact, Singing listing):** `performer@demo.able.local` / `DemoSellerPass123!`
- **Pending UDID Seller (for Admin Queue showcase):** `pending@demo.able.local` / `DemoSellerPass123!`
- **Verified Corporate Buyer:** `buyer@demo.able.local` / `DemoBuyerPass123!`

> Note: Dev OTP codes print to backend server logs via the console email/SMS dev adapters. UDID documents are isolated in `UDID_STORAGE_DIR` outside `MEDIA_STORAGE_DIR`.

## Workspace Structure

- `@divyang/shared` (`shared/`) — shared constants, enums, and state-machine definitions (no logic)
- `@divyang/backend` (`backend/`) — Fastify REST/JSON modular monolith + Knex + `pg-boss`
- `@divyang/frontend` (`frontend/`) — React 19 + Vite + React Aria + Tailwind v4 + `react-intl` (`en`, `hi`) PWA
- `@divyang/tests` (`tests/`) — Playwright E2E and `axe-core` accessibility suites

## Common Commands

- `npm run dev` — run backend and frontend in dev mode via Turborepo
- `npm run build` — build all workspaces
- `npm test` — run `prettier --check .` + Vitest unit/contract suites across workspaces
- `npm run test:db` — run live PostgreSQL 18 integration suites (`able_test`)
- `npm run lint` — run ESLint across all workspaces
- `npm run format` / `npm run format:check` — format with Prettier or verify formatting
- `npm run test:e2e` — run Playwright E2E & OpenAPI smoke tests (`@divyang/tests`)
- `npm run test:a11y` — run Playwright + `axe-core` WCAG 2.2 AA, keyboard, and 320 px reflow checks (`@divyang/tests`)

ABLE.
