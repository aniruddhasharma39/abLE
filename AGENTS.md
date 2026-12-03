# AGENTS.md — Operating Rules and Shared Memory

> **Read this file first at the start of every session.**  
> Agents share no memory across sessions. This repository and GitHub are the only shared memory.

## 1. Source of Truth and Precedence

1. `docs/SRS-AMENDMENTS.md` (overrides SRS PDF)
2. `docs/SRS Divyang Talent & Enterprise Marketplace Platform.pdf` (IEEE 830 v1.0 draft; faithful Markdown mirror at `docs/SRS.md` — **never edit or rename the PDF**)
3. Conservative design decisions in `docs/DECISIONS.md` and `docs/OPEN-QUESTIONS.md`

Every requirement, route, schema, UI element, and test MUST trace to verbatim SRS IDs (`FR-*`, `NFR-*`, `DM-*`, `IF-*`, `SA-*`, `RK-*`). Never invent requirements. Never leave `TODO` comments for cut scope—move cut requirements to `docs/DEFERRED.md` with their SRS IDs. Never write calendar dates or deadlines into any project document (except keeping the SRS cover header verbatim in `docs/SRS.md`).

## 2. Non-Negotiable Invariants (Hold Even in the Prototype)

Copied from `docs/INVARIANTS.md` (must never be violated):

1. **Non-transactional**: No `Order`, `Payment`, or `Invoice` entity; no payment, checkout, escrow, or logistics (`FR-BND-01..04`, `SA-06`). The `FR-BND-03` disclaimer appears wherever a price or quote shows (`FR-CAT-10`).
2. **MASKED price**: The stored price value is never sent to any client (`FR-PRIV-03`). Defaults: price `MASKED`, contact `GATED` (`FR-PRIV-04`).
3. **Gated contact isolation**: Gated contact never appears in HTML, API responses, search index, sitemap, or cache before the Seller accepts (`FR-PRIV-06`, `FR-PRIV-11`, `SA-03`).
4. **UDID privacy and isolation**: UDID documents are stored outside any public path, served only via short-lived signed URLs (`<= 5 min`) to authorized Admin roles (`Reviewer`, `SuperAdmin`), with every view audited (`FR-UDID-06`, `NFR-SEC-02..03`, `NFR-SEC-14`, `SA-02`). UDID numbers and disability data are never public (`FR-UDID-13`, `NFR-SEC-05`).
5. **Server-side RBAC**: Enforced server-side on every call per the SRS Section 4.0 matrix (`FR-AUTH-09`, `SA-01`).
6. **Transactional append-only audit log**: Written in the same DB transaction as the audited action (`SA-05`, `NFR-AUD-01`). Hash-chain verification is deferred to Phase 2, but the `audit_logs` table shape, `BEFORE UPDATE OR DELETE` trigger, `REVOKE` on the app role, and read-only audit role enforce append-only behavior from day one (`DM-AUD`, `FR-AUD-01..02`).
7. **Accessibility is P0**: Target WCAG 2.2 AA (baseline WCAG 2.1 AA + SC 3.3.8), keyboard-first, alt text required (`FR-PROF-03`, `FR-CAT-02`), status never by colour alone (`FR-PROF-02`, `IF-UI-04`). English + Hindi with all UI strings externalized in ICU message format (`NFR-ACC-06`).
8. **No in-platform chat & no hosted video/audio**: No chat UI exists (`FR-INQ-13`). Video/audio media is linked via allow-listed hosts, never uploaded or hosted (`IF-MED-01..02`).
9. **Fastify schema & DTO discipline**: Every route MUST declare JSON request and per-audience response schemas (`FR-PRIV-03`, `FR-PRIV-06`, `NFR-MNT-01`), AND handlers MUST apply explicit DTO projection (stripping/omitting `MASKED` price fields and `GATED` contact fields before serialization). No relative imports across workspace packages (`@divyang/*`).

## 3. Shared Memory Map (`docs/`)

| File                                                            | Purpose                                                                                              |
| :-------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------- |
| `docs/SRS Divyang Talent & Enterprise Marketplace Platform.pdf` | Immutable source of truth                                                                            |
| `docs/SRS.md`                                                   | Faithful Markdown transcription indexed by requirement ID                                            |
| `docs/00-PROJECT-BRIEF.md`                                      | Concise overview of product, users, and boundaries                                                   |
| `docs/INVARIANTS.md`                                            | Non-negotiable invariants                                                                            |
| `docs/SRS-AMENDMENTS.md`                                        | Product Owner overrides (`AM-01`..`AM-05`)                                                           |
| `docs/TECH-STACK.md`                                            | Adopted stack (`npm` workspaces + Turborepo, plain JS ESM, Fastify, PostgreSQL/Knex, React/Vite PWA) |
| `docs/DEPLOYMENT-PLAN.md`                                       | Planned Docker/containerization and production deployment design (PLANNED, NOT IMPLEMENTED)          |
| `docs/ROADMAP.md`                                               | Phases 0–5 and per-phase exit gates (no calendar dates)                                              |
| `docs/TRACEABILITY.md`                                          | Live map of every formal SRS ID (1 entry per ID) -> Phase -> Module -> Status                        |
| `docs/DECISIONS.md`                                             | Non-obvious technical decisions (decision, reason, SRS IDs; no dates)                                |
| `docs/DEFERRED.md`                                              | Cut or postponed requirements with SRS IDs and target phase/trigger                                  |
| `docs/OPEN-QUESTIONS.md`                                        | Ambiguities/silences logged with conservative defaults and resolution state                          |
| `docs/SRS-ISSUES.md`                                            | Contradictions or omissions identified in the SRS                                                    |
| `docs/ACCESSIBILITY-CHECKLIST.md`                               | WCAG 2.2 AA gates, `ACC-T1`, and `ACC-T2` test procedures                                            |
| `docs/CONTRIBUTING.md`                                          | Branching, commits, code style, and PR conventions                                                   |
| `docs/adr/`                                                     | Architectural Decision Records (`ADR-001`..`ADR-009`)                                                |

## 4. Continuity Protocol (Multiple Devs, Separate Agent Contexts)

### Start of Every Session (Before Writing Code)

1. Read `AGENTS.md`, `docs/DECISIONS.md`, and `docs/TRACEABILITY.md`.
2. Inspect repo and PR state:
   - `git log --oneline -30`
   - `git branch -r`
   - List open PRs (`gh pr list` if available) and read draft PR descriptions.
   - Run the test suite (`npm test`).
3. If docs and code disagree, trust code and tests, fix the doc, and report the discrepancy explicitly.
4. Claim your area by opening a branch named `phase<N><step>-<topic>` (for example, `phase1a-auth-rbac`) and a **DRAFT PR** whose description lists:
   - Area owned
   - Done
   - Unfinished
   - Exact next step
     Do not edit areas covered by someone else's open draft PR; log any conflict in `docs/OPEN-QUESTIONS.md` instead.

### Before Every Commit / PR

- Update `docs/TRACEABILITY.md` statuses (`not started` / `prototype` / `done` / `deferred`) for all requirement IDs touched.
- Record non-obvious technical choices in `docs/DECISIONS.md` (decision, reason, SRS IDs; no calendar dates).
- Move any deferred requirement into `docs/DEFERRED.md` with its SRS IDs (never leave silent gaps or code `TODO`s).
- Run `npm run lint`, `npm run format:check`, `npm run build`, and `npm test` (plus `npm run test:a11y` / `npm run test:e2e` for UI changes).
- Use **Conventional Commits** with SRS requirement IDs in the commit body.

### End of Session

- Update the open draft PR description with current `Done`, `Unfinished`, and `Exact next step`.

## 5. Folder and Toolchain Rules

- Every folder in the repository contains a `README.md` stating its purpose, assigned SRS IDs, and local rules.
- Package manager: **npm** (workspaces + Turborepo). Do NOT introduce `pnpm`, `yarn`, TypeScript, or Docker files until explicitly approved.
- Cross-package imports MUST use package names (`@divyang/shared`), never relative paths across package boundaries.
- Target Node.js is pinned in `.nvmrc` (`24`); PostgreSQL major version is `18` with `pg_trgm`.
