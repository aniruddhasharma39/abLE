# Accessibility Checklist & Test Scripts (`docs/ACCESSIBILITY-CHECKLIST.md`)

> Accessibility is P0 (`docs/INVARIANTS.md`). Target: **WCAG 2.2 Level AA** (encompassing all 50 WCAG 2.1 A+AA criteria plus SC 3.3.8).

## 1. Automated & Manual CI Gates

- **Automated `axe-core` scan (`NFR-ACC-01`):** `0` critical or serious violations across every public and authenticated route.
- **ESLint `eslint-plugin-jsx-a11y`:** Enforced on every PR in `@divyang/frontend`.
- **i18n lint (`NFR-ACC-06`):** Zero hard-coded UI strings; all copy externalized to `frontend/src/i18n/en.json` and `hi.json` (ICU message format); `lang` attribute updated on language switch (`IF-UI-07`).

## 2. Design & Engineering Rules (`IF-UI-01..12`, `NFR-ACC-01..11`)

- **Responsive reflow (`IF-UI-01`):** Zero horizontal scroll at `320 px` CSS width / `400%` zoom (WCAG 1.4.10).
- **Touch targets (`IF-UI-02`):** `>= 44 x 44 CSS px` with `>= 8 px` spacing.
- **Colour & status (`IF-UI-04`, `FR-PROF-02`):** Body text contrast `>= 4.5:1`, large text/UI components `>= 3:1` (high-contrast theme `>= 7:1` in Phase 4, `IF-UI-05`). Status (`Approved`, `Pending`, `Available`, `Masked`, etc.) is NEVER conveyed by colour alone.
- **Keyboard & focus (`NFR-ACC-03`):** Every control operable without a mouse; visible focus indicator `>= 2 px` at `>= 3:1` contrast; zero keyboard traps; skip-to-content link as first focusable element; page heading receives focus on search pagination (`FR-SRCH-05`).
- **Landmarks & forms (`NFR-ACC-04`, `IF-UI-08`):** Semantic HTML (`header`, `nav`, `main`, `footer`), one `h1` per view, no skipped heading levels; every input has visible + programmatic label, `aria-describedby` inline error, and focusable error summary on failed submit.
- **Images & embeds (`FR-PROF-03`, `FR-CAT-02`, `IF-MED-03..04`):** Non-empty alt text required before publish; decorative icons `aria-hidden="true"`; no auto-playing embeds; click-to-load sandboxed iframes with text alternatives.
- **Voice dictation (`NFR-ACC-05`):** Visible labels match accessible names (SC 2.5.3); no custom key listeners hijacking OS dictation.
- **Reduced motion (`IF-UI-06`):** Respect `@media (prefers-reduced-motion: reduce)`.
- **Non-transactional disclaimer (`FR-BND-03`, `FR-CAT-10`):** Present in DOM and announced to screen readers on every listing card, listing detail, and inquiry confirmation.

## 3. Baseline Test Script `ACC-T1` — Onboarding Accessibility (`FR-ONB-06`)

_(Authored per `SRS-ISS-06` because the SRS PDF references `ACC-T1` without defining steps.)_

1. Navigate from `/` to `Join as Seller (Divyang)` and `Join as Buyer` using **Tab / Shift+Tab / Enter** only (no pointer).
2. Switch language between English (`en`) and Hindi (`hi`) in `<= 1` action (`IF-UI-07`) and verify `<html lang>` updates.
3. Trigger validation errors on empty/invalid submission; confirm error summary receives focus and each field error is linked via `aria-describedby`.
4. Complete form inputs using keyboard only and verify with OS voice dictation / screen reader (NVDA or TalkBack) that visible labels match accessible names (SC 2.5.3) and no cognitive puzzle CAPTCHA blocks login (`FR-AUTH-07`, SC 3.3.8).
5. Upload a UDID file via keyboard-activated file picker and inspect status announcements (`aria-live`).

## 4. Baseline Test Script `ACC-T2` — Core P0 Flows Across Assistive Tech (`NFR-ACC-02`)

_(Authored per `SRS-ISS-06`; target pairings: NVDA + Firefox, JAWS + Chrome, VoiceOver + Safari, TalkBack + Chrome.)_

1. **Guest Search (`FR-SRCH-06`):** Search/filter listings, move across pagination (`FR-SRCH-05` heading focus), verify card alt text and `"Log in to view profile"` prompt.
2. **Buyer Login & Inquiry (`FR-INQ-01..03`):** Authenticate, inspect a `PUBLIC_FIXED` vs `MASKED` listing (confirm `FR-BND-03` disclaimer is read), submit an inquiry with consent checkbox.
3. **Seller Accept & Contact Reveal (`FR-INQ-05..06`):** Authenticate as Seller, review inquiry notification, accept via confirmation dialog, verify gated contact reveal is announced cleanly.
4. **Admin Verification (`FR-UDID-05..07`):** Keyboard-navigate verification queue table, inspect signed watermarked preview metadata, record Approve or Reject (reason code + `>= 20`-char note).
