# SRS Amendments (`docs/SRS-AMENDMENTS.md`)

These amendments are authoritative Product Owner overrides and take precedence over `docs/SRS Divyang Talent & Enterprise Marketplace Platform.pdf`.

## AM-01 — PWA-Only v1 (No Native Mobile Apps, No Push Notifications)

- v1 is delivered exclusively as a responsive Progressive Web App (PWA); there are no native Android or iOS applications.
- Native-only requirements (`IF-UI-11`, `NFR-PERF-08`) are deferred.
- No push notifications (neither mobile push nor Web Push) in v1; notifications use in-app delivery plus email/SMS adapters per `IF-NOT-*` and `AM-05`.

## AM-02 — Manual Admin UDID Verification in v1

- UDID verification is manual Admin review in v1 (`A-01`).
- Build a `UdidVerifier` provider interface with a manual Admin-queue implementation for v1; an automated government UDID-portal API implementation is planned for v2.

## AM-03 — Minor Sellers (<18) Draft Flow and Prototype Stub

- Minors (`< 18`) may register as Sellers for **SERVICES only**, with a mandatory guardian-operated account and verifiable guardian consent (DPDP Act s.9).
- **DRAFT flow, pending legal review**:
  1. DOB gate at Seller onboarding (`FR-ONB-03`).
  2. Collect guardian details.
  3. Guardian registers via own OTP and records verifiable consent.
  4. Guardian proof reviewed and approved by Admin.
  5. Guardian operates the account (`audit_logs.actor_id` = guardian, `on_behalf_of_id` = minor Seller).
  6. Contact visibility is forced `GATED`, and only the guardian's contact details are ever revealed.
  7. Mandatory re-consent when the Seller reaches age 18.
  8. Guardian can revoke consent/delegation at any time.
- Log in `docs/OPEN-QUESTIONS.md`: adult Sellers under lawful guardianship (e.g., RPwD Act / National Trust Act guardianship) are not covered by the SRS (`OQ-01`).
- **Prototype scope**: schema fields and a stub only; full minor/guardian workflow is scheduled for Phase 2.

## AM-04 — Admin Count, Combinable Admin Sub-Roles, and Separation of Duties

- At least **2 Admins** at launch.
- Roles (Admin sub-roles: `REVIEWER`, `MODERATOR`, `SUPER_ADMIN` per `FR-ADM-04`; see `OQ-02`) are combinable on one Admin account; `SELLER` and `BUYER` remain separate, immutable tracks per `FR-ONB-01` and Section 4.0 RBAC.
- `FR-MOD-05` (appeal review) and `RK-02` (second reviewer on flagged UDID cases) strictly require **different people** (`reviewer_id != appeal_reviewer_id`).

## AM-05 — Adopted Tech Stack, Directory Layout, and Phased Delivery

- The tech stack (`docs/TECH-STACK.md`), repository directory layout, and phases (`docs/ROADMAP.md`) are adopted.
- Updated engineering overrides to `AM-05` approved before Phase 0:
  - Package manager is **npm** workspaces + Turborepo (not `pnpm`).
  - Containerization / Docker is **PLANNED, NOT IMPLEMENTED** (`docs/DEPLOYMENT-PLAN.md`); local development runs directly on Node.js (`>= 24`) against local PostgreSQL (`18` with `pg_trgm`).
  - `tests/` is a dedicated npm workspace (`@divyang/tests`) isolating Playwright and `axe-core` dependencies.
  - Phase 1 cuts (admin MFA, malware scan engine, image pre-checks, guardian/minor flow, UDID expiry scheduler, moderation queue, analytics dashboard, DPDP rights flows, audit hash chain, Hindi transliteration/typo search, rate limiting beyond login) are tracked in `docs/DEFERRED.md`.
