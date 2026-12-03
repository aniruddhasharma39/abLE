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

### Database Setup & Local Dev Server (When Running Against Local PostgreSQL 18)

Ensure your local PostgreSQL 18 service is running and `DATABASE_URL` in `.env` points to it, then run:

```bash
npm run db:setup    # creates the target database and enables pg_trgm
npm run db:migrate  # applies Knex migrations
npm run db:seed     # loads seed data
npm run dev         # starts backend and frontend via Turborepo
```

## Workspace Structure

- `@divyang/shared` (`shared/`) — shared constants, enums, and state-machine definitions (no logic)
- `@divyang/backend` (`backend/`) — Fastify REST/JSON modular monolith + Knex + `pg-boss`
- `@divyang/frontend` (`frontend/`) — React 19 + Vite + React Aria + Tailwind v4 + `react-intl` (`en`, `hi`) PWA
- `@divyang/tests` (`tests/`) — Playwright E2E and `axe-core` accessibility suites

## Common Commands

- `npm run dev` — run backend and frontend in dev mode via Turborepo
- `npm run build` — build all workspaces
- `npm test` — run Vitest test suites across workspaces
- `npm run lint` — run ESLint across all workspaces
- `npm run format:check` — verify Prettier formatting
- `npm run test:e2e` — run Playwright E2E tests (`@divyang/tests`)
- `npm run test:a11y` — run Playwright + `axe-core` accessibility checks (`@divyang/tests`)

ABLE.
