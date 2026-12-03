# Development Roadmap (`docs/ROADMAP.md`)

> No calendar dates or deadlines appear in this document. Progress is gated strictly by exit criteria and `docs/TRACEABILITY.md`.

## Phase 0 — Foundations (Current Phase; Stop for Review at Completion)

- Authoritative documentation baseline: `AGENTS.md`, `docs/SRS.md`, `docs/00-PROJECT-BRIEF.md`, `docs/INVARIANTS.md`, `docs/SRS-AMENDMENTS.md`, `docs/TECH-STACK.md`, `docs/DEPLOYMENT-PLAN.md` (planned, not implemented), `docs/ROADMAP.md`, `docs/TRACEABILITY.md`, `docs/DECISIONS.md`, `docs/DEFERRED.md`, `docs/OPEN-QUESTIONS.md`, `docs/SRS-ISSUES.md`, `docs/ACCESSIBILITY-CHECKLIST.md`, `docs/CONTRIBUTING.md`, and `docs/adr/ADR-001..009`.
- Full directory skeleton with `README.md` in every folder.
- Tooling & empty skeletons: npm workspaces + Turborepo, ESLint + Prettier, Vitest, Playwright + `axe-core`, Fastify `/health` + `@fastify/swagger` OpenAPI skeleton, React 19 + Tailwind v4 + `vite-plugin-pwa` shell, `.env.example`, GitHub Actions CI, PR template.
- **Exit Gate:** `npm install && npm test` passes with zero feature code; `npm run lint`, `npm run format:check`, and `npm run build` succeed; every formal SRS ID appears once in `docs/TRACEABILITY.md`; zero calendar dates in authored docs.

## Phase 1 — Vertical Slice Prototype

Delivered in five sequential sub-steps with a concise status report after each:

- **Phase 1a — Auth, RBAC, Consent & Minimal Audit Table**
  - Dual-track Seller/Buyer registration (`FR-ONB-01..04`), mobile+OTP (console dev adapter) and email+password (`Argon2id`) auth (`FR-AUTH-01..03`), short-lived JWT + DB-backed session revocation (`FR-AUTH-04`), server-side RBAC matrix middleware (`FR-AUTH-09`, `SA-01`), login rate limiting (`FR-AUTH-06`), unbundled DPDP consent ledger, and append-only `audit_logs` written in the same transaction (`SA-05`, `FR-AUD-01`).
- **Phase 1b — Seller Verification & Admin Queue**
  - Seller basic identity + UDID/certificate upload (`FR-UDID-01`), duplicate UDID deterministic hash check (`FR-UDID-03`), private `StorageProvider` outside public paths (`SA-02`), manual `UdidVerifier` (`AM-02`), Admin verification queue (`FR-UDID-05`), signed short-lived expiring URL viewer (`FR-UDID-06`), and Approve / Reject with mandatory reason code + note (`FR-UDID-04`, `FR-UDID-07`, `FR-UDID-09`, core `3.2` state machine).
- **Phase 1c — Seller Profile, Catalogue, Privacy Modes & PWA Shell**
  - LinkedIn-style Seller profile (`FR-PROF-01..03`, `FR-PROF-06`), `Product` & `Service` listings + seeded categories (`FR-CAT-01..08`, `FR-CAT-10`), `PUBLIC_FIXED` / `STARTING_FROM_RANGE` / `MASKED` price visibility with `MASKED` default (`FR-PRIV-01..04`), mandatory `FR-BND-03` disclaimer on every price/listing surface, EN/HI externalized `react-intl` UI shell, and PWA manifest (`AM-01`).
- **Phase 1d — Search/Discovery, Structured Inquiries & Gated Contact Reveal**
  - Postgres FTS (`tsvector` + `pg_trgm`) behind `SearchService` (`FR-SRCH-01..06` basic filters/pagination, Guest cards without contact or full portfolio), structured inquiry submission (`FR-INQ-01..04`), Seller Accept / Decline / Report (`FR-INQ-05`), atomic same-transaction two-way contact reveal (`FR-INQ-06`, `FR-PRIV-05..07`), 7-day expiry (`FR-INQ-07` basic), and in-app + console notifications (`IF-NOT-01`, `SA-04`).
- **Phase 1e — Seeds, Accessibility Pass & Runbook**
  - Deterministic seed data (`npm run db:seed`), full keyboard & automated Playwright + `axe-core` audit (`0` critical/serious violations), demo script, and local run instructions.

_(Items intentionally excluded from Phase 1 are logged with their SRS IDs in `docs/DEFERRED.md`.)_

## Phase 2 — Compliance & Identity Hardening

- Admin TOTP/hardware-key MFA (`FR-AUTH-05`).
- Cryptographic hash chain verification & 7-year retention controls on `audit_logs` (`FR-AUD-02`, `FR-AUD-03`).
- DPDP data-principal rights (`NFR-SEC-07`, `NFR-SEC-08`): access summary, correction, 30-day soft/hard erasure, nominee designation, consent withdrawal UX (`NFR-SEC-06`), inquiry 24-month anonymization (`FR-INQ-12`).
- Guardian / Caregiver / NGO delegated operation (`FR-ONB-05`, `FR-PROF-09`) and Minors (`< 18`) Services-only guardian flow pending legal sign-off (`AM-03`, `OQ-01`).

## Phase 3 — Verification Completion, Moderation & Admin Analytics

- UDID upload automated pre-checks (magic bytes, malware scan, DPI/resolution, blur score) (`FR-UDID-02`, `NFR-SEC-12`) and re-submission cap (`FR-UDID-08`).
- `pg-boss` Temporary UDID expiry scheduler + T-30/T-7/T-1 reminders (`FR-UDID-10..11`) and verification SLA escalation (`FR-UDID-12`).
- Moderation queue, SLA timers, user/listing/inquiry reporting, suspensions, and separate-Admin appeals (`FR-MOD-01..05`, `FR-INQ-10..11`, `AM-04`).
- Automated edit screening (`FR-PROF-07`, `FR-CAT-09`) and Admin analytics dashboard with accessible data tables + non-PII CSV export (`FR-ADM-01..04`).

## Phase 4 — Search, Notifications & Media Completion

- Full English + Hindi Devanagari transliteration (`"gulab"` -> `"गुलाब"`), edit-distance `<= 1` typo tolerance, and zero-result suggestions (`FR-SRCH-01`, `FR-SRCH-07`).
- Full anti-scraping/rate limits across search, reveals (`<= 30/day`), and inquiries (`FR-SRCH-08`, `FR-PRIV-08..10`, `FR-INQ-08..09`, `NFR-SEC-10`).
- Image derivative processing (WebP/AVIF, `srcset`, EXIF GPS strip, `<= 200 KB` at `800 px`) (`IF-MED-06..07`, `NFR-PERF-07`), weekly broken-embed link checker (`IF-MED-05`), and notification retries + per-event user preferences (`IF-NOT-02..05`, `NFR-REL-04`).
- High-contrast theme toggle, font-size switcher, session-timeout warning, and active-listing 100 cap + slug history (`IF-UI-03`, `IF-UI-05`, `IF-UI-10`, `FR-PROF-08`, `FR-CAT-11`).

## Phase 5 — Hardening & Launch Readiness

- External WCAG 2.1/2.2 AA accessibility audit with NVDA/JAWS/VoiceOver/TalkBack (`NFR-ACC-01..02`, `ACC-T1`, `ACC-T2`).
- Published Accessibility Statement (`NFR-ACC-10`), Grievance Officer workflow (`NFR-SEC-16`), and tagged PDF/UA exports (`NFR-ACC-11`).
- OWASP ASVS Level 2 penetration test prep, breach runbook tabletop (`NFR-SEC-09`, `NFR-SEC-11`), load/chaos tests (`NFR-PERF-01..06`, `NFR-REL-01..04`, `NFR-SCL-01..05`), and containerization/deployment activation (`docs/DEPLOYMENT-PLAN.md`).

---

## Per-Phase Exit Gate (Mandatory Before Advancing)

1. All workspace tests (`npm test`) and Playwright/a11y suites pass (`0` critical/serious `axe-core` violations).
2. `npm run lint`, `npm run format:check`, and `npm run build` pass with zero errors.
3. `docs/TRACEABILITY.md` is updated for every requirement ID touched.
4. Zero invariant violations (`docs/INVARIANTS.md`) and zero unlogged silent cuts (`docs/DEFERRED.md`).
