# Contributing Guide (`docs/CONTRIBUTING.md`)

## 1. Environment Requirements

- **Node.js:** `>= 24` (use `.nvmrc`).
- **Package Manager:** `npm` (workspaces + Turborepo). Do NOT install or use `pnpm` or `yarn`, and do NOT add TypeScript or Docker files.
- **Database (Phase 1+):** Local **PostgreSQL 18** with the `pg_trgm` extension (`npm run db:setup` initializes the database and enables `pg_trgm`).

## 2. Continuity Protocol

Follow the start-of-session, pre-commit, and end-of-session protocol in `/AGENTS.md`:

- Branch naming: `phase<N><step>-<topic>` (e.g., `phase1a-auth-rbac`).
- Open a Draft PR early to claim your module/area and list `Area`, `Done`, `Unfinished`, and `Exact next step`.
- Update `docs/TRACEABILITY.md`, `docs/DECISIONS.md`, and `docs/DEFERRED.md` before every commit/PR.

## 3. Code Standards

- **Plain JavaScript (ESM)** across all workspaces (`"type": "module"`).
- **Cross-package imports:** Import shared items from `@divyang/shared` only; never use relative paths across package boundaries. `import/no-extraneous-dependencies` is enforced in ESLint.
- **Fastify API routes:** Every route MUST declare JSON request and per-audience response schemas, AND handlers must explicitly strip/omit unauthorized fields (`MASKED` prices, `GATED` contacts, UDID data).
- **Accessibility:** Zero `eslint-plugin-jsx-a11y` warnings/errors, zero `axe-core` critical/serious failures, externalized EN/HI strings via `react-intl` (`no hard-coded UI strings`).
- **No `TODO`s for cut scope:** Deferred items belong in `docs/DEFERRED.md` with SRS IDs.
- **No calendar dates or deadlines** in docs.

## 4. Commit Format (Conventional Commits)

Format:

```text
<type>(<scope>): <concise summary>

SRS: <FR-..., NFR-..., SA-...>
```

Types: `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`.

## 5. Required Checks Before Opening / Updating a PR

```bash
npm run lint
npm run format:check
npm run build
npm test
```

For UI/E2E changes (Phase 1+), also run `npm run test:e2e` and `npm run test:a11y`.
