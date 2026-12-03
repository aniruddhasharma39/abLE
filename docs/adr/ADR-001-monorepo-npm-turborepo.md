# ADR-001: Monorepo with npm Workspaces and Turborepo

- **Status:** Accepted
- **SRS / Amendment IDs:** `AM-05`, `NFR-MNT-01`

## Decision

Use a single monorepo containing four npm workspace packages (`@divyang/shared`, `@divyang/backend`, `@divyang/frontend`, `@divyang/tests`) orchestrated by Turborepo (`turbo` v2.x, `tasks` configuration).

## Reason

1. Agents and engineers share one source of truth for the SRS, OpenAPI contracts, and `@divyang/shared` constants/enums/state machines so frontend and backend cannot drift.
2. `npm` is pre-installed alongside Node 24 (`engines: >= 24`, `.nvmrc: 24`), eliminating extra package-manager installation friction locally and in CI (`actions/setup-node` with npm cache).
3. Turborepo runs `build`, `lint`, and `test` across workspaces in dependency order with caching, while isolating Playwright/axe dependencies inside `@divyang/tests`.
4. A monorepo is not a monolith in architecture: `@divyang/backend` enforces modular boundaries internally via six isolated Fastify plugins.

## Tradeoffs & Mitigations

- **npm flat hoisting:** `node_modules` hoisting can allow accidental undeclared imports across packages.  
  _Mitigation:_ Declare `"@divyang/shared": "*"` explicitly in `@divyang/backend` and `@divyang/frontend`, disallow relative cross-package imports, and enforce ESLint `import/no-extraneous-dependencies` in every workspace.
