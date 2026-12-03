# `frontend/src/components/`

- **Purpose:** Shared accessible UI primitives built on `react-aria-components` (skip link, buttons, form controls with `aria-describedby` and error summaries, `FR-BND-03` disclaimer banner, status badges with non-colour indicators).
- **SRS IDs:** `IF-UI-01..08`, `NFR-ACC-01..06`, `FR-BND-03`, `FR-CAT-10`, `FR-PROF-02`.
- **Rules:** Native semantics or React Aria primitives first; `>= 44 x 44 CSS px` touch targets (`IF-UI-02`); never convey status by colour alone (`IF-UI-04`).
