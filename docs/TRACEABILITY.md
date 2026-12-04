# Requirements Traceability Matrix (`docs/TRACEABILITY.md`)

> **Rule:** Every formal SRS requirement ID (`FR-*`, `SA-*`, `IF-*`, `NFR-*`, `DM-*`, `RK-*`) appears **exactly once** in this file, mapped to its assigned Phase/Sub-step, Owning Module, and Status.  
> **Statuses:** `not started` | `prototype` | `done` | `deferred`

## 1. Platform Boundaries (`FR-BND`)

| ID          | Summary                                                | Phase    | Module                          | Status      |
| :---------- | :----------------------------------------------------- | :------- | :------------------------------ | :---------- |
| `FR-BND-01` | No payment/deposit/fund processing                     | Phase 1a | All (Invariant)                 | prototype   |
| `FR-BND-02` | No payment gateway, checkout, escrow, logistics API    | Phase 1a | All (Invariant)                 | prototype   |
| `FR-BND-03` | Non-transactional disclaimer on every price/quote page | Phase 1c | `profile-catalogue`, `frontend` | not started |
| `FR-BND-04` | No Order, Payment, or Invoice entity in data model     | Phase 1a | `backend/migrations`            | prototype   |

## 2. System Architecture (`SA`)

| ID      | Summary                                                        | Phase    | Module                                     | Status      |
| :------ | :------------------------------------------------------------- | :------- | :----------------------------------------- | :---------- |
| `SA-01` | Stateless services; server-side authz at gateway and service   | Phase 1a | `common/rbac`, `identity-consent`          | prototype   |
| `SA-02` | UDID store physically isolated; signed URL access only         | Phase 1b | `providers/storage`, `seller-verification` | not started |
| `SA-03` | Search index rebuildable from DB; zero contact or masked price | Phase 1d | `search-discovery`                         | not started |
| `SA-04` | Asynchronous notifications with retries and in-app fallback    | Phase 1d | `common/notifications`                     | not started |
| `SA-05` | Audit log written inside same DB transaction as audited action | Phase 1a | `common/audit`                             | prototype   |
| `SA-06` | No component integrates payment, checkout, escrow, logistics   | Phase 1a | All (Invariant)                            | prototype   |

## 3. Functional Requirements (`FR`)

### 3.1 Authentication & Dual-Track Onboarding (`FR-AUTH`, `FR-ONB`)

| ID           | Summary                                                                         | Phase    | Module                                    | Status      |
| :----------- | :------------------------------------------------------------------------------ | :------- | :---------------------------------------- | :---------- |
| `FR-AUTH-01` | Mobile+OTP and email+password registration/login                                | Phase 1a | `identity-consent`                        | prototype   |
| `FR-AUTH-02` | Verify contact channel before account activation                                | Phase 1a | `identity-consent`                        | prototype   |
| `FR-AUTH-03` | Single-use password reset link (`<= 30 min`)                                    | Phase 2  | `identity-consent`                        | not started |
| `FR-AUTH-04` | Short-lived access token (`<= 15 min`), rotating refresh, `<= 60 s` revoke      | Phase 1a | `identity-consent`                        | prototype   |
| `FR-AUTH-05` | Mandatory Admin MFA (TOTP or hardware key)                                      | Phase 2  | `identity-consent`                        | not started |
| `FR-AUTH-06` | Login rate limiting (10/account/h, 30/IP/h, HTTP 429)                           | Phase 1a | `common/rate-limit`, `identity-consent`   | prototype   |
| `FR-AUTH-07` | Accessible anti-bot proof (honeypot + rate limit + OTP; no visual/audio puzzle) | Phase 2  | `identity-consent`, `frontend`            | not started |
| `FR-AUTH-08` | One mobile and one email map to at most one account                             | Phase 1a | `identity-consent`                        | prototype   |
| `FR-AUTH-09` | Server-side RBAC enforcement per 4.0 matrix (HTTP 403 + audit)                  | Phase 1a | `common/rbac`                             | prototype   |
| `FR-ONB-01`  | Dual-track entry URLs ("Join as Seller (Divyang)" / "Join as Buyer")            | Phase 1a | `identity-consent`, `frontend`            | prototype   |
| `FR-ONB-02`  | Buyer onboarding (`<= 3` steps, Individual/Corporate, optional GSTIN)           | Phase 1a | `identity-consent`, `frontend`            | prototype   |
| `FR-ONB-03`  | Seller onboarding basic identity + Draft auto-save                              | Phase 1a | `identity-consent`, `seller-verification` | prototype   |
| `FR-ONB-04`  | Explicit unbundled DPDP consent with timestamp, notice version, IP              | Phase 1a | `identity-consent`                        | prototype   |
| `FR-ONB-05`  | Guardian/Caregiver/NGO assisted mode & delegated OTP auth                       | Phase 2  | `identity-consent`, `profile-catalogue`   | not started |
| `FR-ONB-06`  | Keyboard, screen reader & dictation accessible onboarding (`ACC-T1`)            | Phase 1e | `frontend`, `tests/a11y`                  | not started |

### 3.2 UDID Verification & Admin Approval (`FR-UDID`)

| ID           | Summary                                                                 | Phase    | Module                                           | Status      |
| :----------- | :---------------------------------------------------------------------- | :------- | :----------------------------------------------- | :---------- |
| `FR-UDID-01` | UDID card/certificate upload, number/flag, Permanent/Temporary validity | Phase 1b | `seller-verification`                            | not started |
| `FR-UDID-02` | Upload pre-checks (magic bytes, malware scan, DPI/px, blur)             | Phase 3  | `providers/malware-scan`, `seller-verification`  | not started |
| `FR-UDID-03` | Duplicate UDID deterministic hash check & fraud flag                    | Phase 1b | `seller-verification`                            | not started |
| `FR-UDID-04` | Draft to Pending Verification transition & <= 60 s notification         | Phase 1b | `seller-verification`, `common/notifications`    | not started |
| `FR-UDID-05` | Admin verification queue (oldest first, filterable)                     | Phase 1b | `seller-verification`, `frontend`                | not started |
| `FR-UDID-06` | Signed expiring (`<= 5 min`) watermarked document viewer + audit        | Phase 1b | `seller-verification`, `providers/storage`       | not started |
| `FR-UDID-07` | Admin Approve or Reject (mandatory reason code + >= 20 char note)       | Phase 1b | `seller-verification`, `providers/udid-verifier` | not started |
| `FR-UDID-08` | Rejected Seller re-submission (linked history, max 5 per 30 days)       | Phase 3  | `seller-verification`                            | not started |
| `FR-UDID-09` | Verified badge ("Verified by platform staff") on Approve                | Phase 1b | `seller-verification`, `profile-catalogue`       | not started |
| `FR-UDID-10` | Temporary UDID expiry scheduler + T-30/T-7/T-1 reminders                | Phase 3  | `common/scheduler`, `seller-verification`        | not started |
| `FR-UDID-11` | Renewal submission from UDID Expired restoring prior listings           | Phase 3  | `seller-verification`, `profile-catalogue`       | not started |
| `FR-UDID-12` | Verification SLA overdue (> 3d) and escalation (> 5d) alerts            | Phase 3  | `seller-verification`, `common/scheduler`        | not started |
| `FR-UDID-13` | UDID masked (`4...2`) everywhere; zero UDID fields to Buyer/Guest       | Phase 1b | `seller-verification`, `profile-catalogue`       | not started |

### 3.3 Seller Profile & Portfolio (`FR-PROF`)

| ID           | Summary                                                                                         | Phase    | Module                                      | Status      |
| :----------- | :---------------------------------------------------------------------------------------------- | :------- | :------------------------------------------ | :---------- |
| `FR-PROF-01` | Profile fields (banner, photo, name, headline, tags, bio, city/state, experience, availability) | Phase 1c | `profile-catalogue`                         | not started |
| `FR-PROF-02` | Availability status (`Available`, `Limited`, `Not Taking Orders`) as text                       | Phase 1c | `profile-catalogue`, `frontend`             | not started |
| `FR-PROF-03` | Image uploads (<= 10 MB, gallery <= 30) with mandatory alt text (<= 250 chars)                  | Phase 1c | `profile-catalogue`, `providers/storage`    | not started |
| `FR-PROF-04` | Up to 10 allow-listed audio/video embed links (oEmbed, click-to-load)                           | Phase 4  | `profile-catalogue`, `frontend`             | not started |
| `FR-PROF-05` | Title + transcript/caption link on media; missing transcript warning                            | Phase 4  | `profile-catalogue`, `frontend`             | not started |
| `FR-PROF-06` | Profile publicly visible only when Approved and >= 1 listing or >= 3 portfolio items            | Phase 1c | `profile-catalogue`                         | not started |
| `FR-PROF-07` | Automated text/image edit screen holding previous version live                                  | Phase 3  | `profile-catalogue`, `moderation-analytics` | not started |
| `FR-PROF-08` | Editable shareable slug (`/s/<slug>`, 1/30d, 90-day 301 redirect)                               | Phase 4  | `profile-catalogue`                         | not started |
| `FR-PROF-09` | Assisted operation profile editor & Seller-controlled "Managed by" toggle                       | Phase 2  | `profile-catalogue`, `frontend`             | not started |

### 3.4 Product & Service Catalogue (`FR-CAT`)

| ID          | Summary                                                                                                | Phase    | Module                                      | Status      |
| :---------- | :----------------------------------------------------------------------------------------------------- | :------- | :------------------------------------------ | :---------- |
| `FR-CAT-01` | Product/Service listing states (`Draft`, `Active`, `Paused`, `Removed`, `Hidden by Admin`)             | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-02` | Common listing fields (title, category, description, 1–10 images w/ alt, origin, tags, price mode)     | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-03` | Seeded & Admin-extensible Product categories                                                           | Phase 1c | `profile-catalogue`, `moderation-analytics` | not started |
| `FR-CAT-04` | Product fields (MOQ, lead time, shipping scope, customization, corporate bulk, capacity)               | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-05` | Optional 14-digit seller-declared FSSAI number for Food Products (no "Verified" claim)                 | Phase 1c | `profile-catalogue`, `frontend`             | not started |
| `FR-CAT-06` | Seeded & Admin-extensible Service categories loaded from DB                                            | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-07` | Service fields (sample link, travel radius/online, event types, calendar window, group size, duration) | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-08` | Edit, pause, resume & 30-day soft-delete own listings (inquiries remain answerable)                    | Phase 1c | `profile-catalogue`                         | not started |
| `FR-CAT-09` | Material edits on Active listing trigger automated moderation screen                                   | Phase 3  | `profile-catalogue`, `moderation-analytics` | not started |
| `FR-CAT-10` | Non-transactional disclaimer present in DOM & read by screen readers on every listing                  | Phase 1c | `frontend`                                  | not started |
| `FR-CAT-11` | Limit of 100 active listings per Seller                                                                | Phase 4  | `profile-catalogue`                         | not started |

### 3.5 Privacy & Visibility Engine (`FR-PRIV`)

| ID           | Summary                                                                                     | Phase    | Module                                                        | Status      |
| :----------- | :------------------------------------------------------------------------------------------ | :------- | :------------------------------------------------------------ | :---------- |
| `FR-PRIV-01` | `PUBLIC_FIXED` price display with INR unit                                                  | Phase 1c | `profile-catalogue`, `inquiry-visibility`                     | not started |
| `FR-PRIV-02` | `STARTING_FROM_RANGE` ("From ₹X" or "₹X – ₹Y", `X < Y`)                                     | Phase 1c | `profile-catalogue`, `inquiry-visibility`                     | not started |
| `FR-PRIV-03` | `MASKED` ("Price on Request"); stored price never sent to client                            | Phase 1c | `profile-catalogue`, `inquiry-visibility`, `search-discovery` | not started |
| `FR-PRIV-04` | Defaults: new listing `MASKED`, new profile `GATED`                                         | Phase 1c | `profile-catalogue`, `inquiry-visibility`                     | not started |
| `FR-PRIV-05` | `PUBLIC_TO_LOGGED_IN` contact shown to verified Buyers only (never Guests or other Sellers) | Phase 1d | `inquiry-visibility`, `profile-catalogue`                     | not started |
| `FR-PRIV-06` | `GATED` contact withheld everywhere until Seller accepts Buyer inquiry                      | Phase 1d | `inquiry-visibility`                                          | not started |
| `FR-PRIV-07` | Seller channel selection (`phone`, `email`, `whatsapp`) for reveal                          | Phase 1d | `inquiry-visibility`                                          | not started |
| `FR-PRIV-08` | `PUBLIC_TO_LOGGED_IN` -> `GATED` policy notice & 90-day accepted-inquiry retention          | Phase 4  | `inquiry-visibility`, `common/scheduler`                      | not started |
| `FR-PRIV-09` | Per-Buyer contact reveal rate limit (`<= 30 / 24 h`) & Admin flag                           | Phase 4  | `inquiry-visibility`, `common/rate-limit`                     | not started |
| `FR-PRIV-10` | Contact reveal audit log & 12-month "Who has seen my contact" Seller view                   | Phase 4  | `inquiry-visibility`, `common/audit`                          | not started |
| `FR-PRIV-11` | Contact rendered only via authenticated API; `noindex`, no structured markup                | Phase 1d | `frontend`, `inquiry-visibility`                              | not started |

### 3.6 Search, Discovery & Filtering (`FR-SRCH`)

| ID           | Summary                                                                               | Phase    | Module                                  | Status      |
| :----------- | :------------------------------------------------------------------------------------ | :------- | :-------------------------------------- | :---------- |
| `FR-SRCH-01` | Bilingual EN/HI FTS + transliteration ("gulab" <-> "गुलाब") + typo tolerance           | Phase 1d | `search-discovery`                      | not started |
| `FR-SRCH-02` | AND filters (category, city/state, type, bulk, price mode/range, availability) in URL | Phase 1d | `search-discovery`, `frontend`          | not started |
| `FR-SRCH-03` | Stable sort (Relevance, Newest, Nearest city, Recently active; tie-break ID)          | Phase 1d | `search-discovery`                      | not started |
| `FR-SRCH-04` | Only `Active` listings of `Approved` Sellers indexed/returned (`<= 60 s` sync)        | Phase 1d | `search-discovery`                      | not started |
| `FR-SRCH-05` | Keyboard pagination (20/page); focus moves to results heading on page change          | Phase 1d | `search-discovery`, `frontend`          | not started |
| `FR-SRCH-06` | Guest search returns card summary only + "Log in to view profile" prompt              | Phase 1d | `search-discovery`, `frontend`          | not started |
| `FR-SRCH-07` | Zero-result suggestions & general inquiry link for Buyers                             | Phase 4  | `search-discovery`, `frontend`          | not started |
| `FR-SRCH-08` | Search rate limits (60/min IP, 120/min authenticated user)                            | Phase 4  | `common/rate-limit`, `search-discovery` | not started |

### 3.7 Structured Inquiry, Notification & Anti-Spam (`FR-INQ`)

| ID          | Summary                                                                                        | Phase    | Module                                       | Status      |
| :---------- | :--------------------------------------------------------------------------------------------- | :------- | :------------------------------------------- | :---------- |
| `FR-INQ-01` | Verified Buyer submits inquiry against listing or Seller profile                               | Phase 1d | `inquiry-visibility`                         | not started |
| `FR-INQ-02` | Inquiry fields (need type, listing/profile ref, qty/date, city, budget, msg, channel, consent) | Phase 1d | `inquiry-visibility`                         | not started |
| `FR-INQ-03` | Corporate inquiry fields (org name, designation, optional GSTIN) + badge                       | Phase 1d | `inquiry-visibility`, `frontend`             | not started |
| `FR-INQ-04` | Inquiry Submit notification (`<= 60 s`) without Buyer contact                                  | Phase 1d | `inquiry-visibility`, `common/notifications` | not started |
| `FR-INQ-05` | Seller Accept / Decline (10 s undo) / Report actions with confirmation                         | Phase 1d | `inquiry-visibility`, `frontend`             | not started |
| `FR-INQ-06` | Atomic same-transaction two-way contact reveal on Accept                                       | Phase 1d | `inquiry-visibility`, `common/notifications` | not started |
| `FR-INQ-07` | 7-day inquiry expiry, day-2/day-5 reminders, single re-submission                              | Phase 1d | `inquiry-visibility`, `common/scheduler`     | not started |
| `FR-INQ-08` | Inquiry anti-spam caps (5/24h, 2/seller/7d, 2/24h for `< 24 h` accounts)                       | Phase 4  | `inquiry-visibility`, `common/rate-limit`    | not started |
| `FR-INQ-09` | Inquiry text content screening (URLs, phones/emails, EN/HI abuse lexicon)                      | Phase 4  | `inquiry-visibility`                         | not started |
| `FR-INQ-10` | Seller blocks Buyer immediately with neutral Buyer message                                     | Phase 3  | `inquiry-visibility`                         | not started |
| `FR-INQ-11` | 3 Reported inquiries in 30 days auto-suspends Buyer inquiry rights                             | Phase 3  | `inquiry-visibility`, `moderation-analytics` | not started |
| `FR-INQ-12` | Inquiry 24-month retention then anonymization job                                              | Phase 2  | `common/scheduler`, `inquiry-visibility`     | not started |
| `FR-INQ-13` | No in-platform messaging/chat UI in v1                                                         | Phase 1d | `inquiry-visibility`, `frontend`             | not started |

### 3.8 Reporting, Moderation, Admin & Audit (`FR-MOD`, `FR-ADM`, `FR-AUD`)

| ID          | Summary                                                                                                       | Phase    | Module                                        | Status      |
| :---------- | :------------------------------------------------------------------------------------------------------------ | :------- | :-------------------------------------------- | :---------- |
| `FR-MOD-01` | Logged-in user report on user/listing/service/inquiry (`<= 5 s` ref ID)                                       | Phase 3  | `moderation-analytics`                        | not started |
| `FR-MOD-02` | Priority moderation queue (P1 <= 24 h, P2 <= 72 h) with SLA timers                                            | Phase 3  | `moderation-analytics`, `frontend`            | not started |
| `FR-MOD-03` | Admin moderation actions (Dismiss, Warn, Hide, Remove, Suspend, Reinstate) + reason                           | Phase 3  | `moderation-analytics`                        | not started |
| `FR-MOD-04` | Suspended Seller: profile/listings hidden, inquiries expired, appeal-only login                               | Phase 3  | `moderation-analytics`, `seller-verification` | not started |
| `FR-MOD-05` | Single appeal within 15 days; different Admin required to review                                              | Phase 3  | `moderation-analytics`                        | not started |
| `FR-ADM-01` | Admin user management (search, history, flag, suspend, reinstate, remove, bulk <= 100)                        | Phase 3  | `moderation-analytics`                        | not started |
| `FR-ADM-02` | Admin analytics dashboard (Sellers, turnaround, listings, inquiries, moderation SLAs)                         | Phase 3  | `moderation-analytics`, `frontend`            | not started |
| `FR-ADM-03` | Keyboard-reachable data table alternative & non-PII CSV export for every chart                                | Phase 3  | `moderation-analytics`, `frontend`            | not started |
| `FR-ADM-04` | Combinable Admin sub-roles (`Reviewer`, `Moderator`, `SuperAdmin`)                                            | Phase 3  | `common/rbac`, `moderation-analytics`         | not started |
| `FR-AUD-01` | Append-only audit log for auth, roles, verification, doc views, moderation, reveals, consent, exports, config | Phase 1a | `common/audit`                                | prototype   |
| `FR-AUD-02` | Immutable write-once audit storage (hash chain + trigger/WORM + >= 7y retention)                              | Phase 2  | `common/audit`                                | not started |
| `FR-AUD-03` | SuperAdmin audit log search (`<= 3 s` p95 over 10M entries)                                                   | Phase 2  | `common/audit`, `moderation-analytics`        | not started |

---

## 4. External Interface Requirements (`IF`)

| ID          | Summary                                                                           | Phase    | Module                                                     | Status      |
| :---------- | :-------------------------------------------------------------------------------- | :------- | :--------------------------------------------------------- | :---------- |
| `IF-UI-01`  | Responsive layout: zero horizontal scroll at 320 px / 400% zoom                   | Phase 1c | `frontend`                                                 | not started |
| `IF-UI-02`  | Touch targets `>= 44 x 44 CSS px` with `>= 8 px` spacing                          | Phase 1c | `frontend`                                                 | not started |
| `IF-UI-03`  | Usable at 200% text size + Normal/Large/Extra Large switcher                      | Phase 4  | `frontend`                                                 | not started |
| `IF-UI-04`  | Colour contrast (`>= 4.5:1` text, `>= 3:1` UI); status never colour-only          | Phase 1c | `frontend`                                                 | not started |
| `IF-UI-05`  | Persisted high-contrast theme (`>= 7:1` body text)                                | Phase 4  | `frontend`                                                 | not started |
| `IF-UI-06`  | `prefers-reduced-motion` disables animations/auto-moving content                  | Phase 1c | `frontend`                                                 | not started |
| `IF-UI-07`  | EN + HI language switch reachable in `<= 1` action; `lang` attributes set         | Phase 1c | `frontend/src/i18n`                                        | not started |
| `IF-UI-08`  | Accessible form labels, `aria-describedby` inline errors, focusable error summary | Phase 1c | `frontend/src/components`                                  | not started |
| `IF-UI-09`  | Plain language (Flesch-Kincaid <= 8, one task per onboarding screen)              | Phase 5  | `frontend`                                                 | not started |
| `IF-UI-10`  | Session timeout warning (`>= 2 min`) + 30 s draft auto-save                       | Phase 4  | `frontend`                                                 | not started |
| `IF-UI-11`  | Native mobile accessibility APIs (Android/iOS)                                    | Deferred | N/A (`AM-01`)                                              | deferred    |
| `IF-UI-12`  | Disability-sensitive person-first copy reviewed by advisory panel                 | Phase 5  | `frontend/src/i18n`                                        | not started |
| `IF-MED-01` | Platform stores images only; zero audio/video upload endpoint                     | Phase 1c | `profile-catalogue`, `providers/storage`                   | not started |
| `IF-MED-02` | Allow-listed media embed hosts only (YouTube, Vimeo, SoundCloud, Instagram)       | Phase 4  | `profile-catalogue`                                        | not started |
| `IF-MED-03` | Privacy-enhanced sandboxed lazy iframes, click-to-play, strict CSP frame-src      | Phase 4  | `frontend`, `backend`                                      | not started |
| `IF-MED-04` | Embed title and text alternative warning                                          | Phase 4  | `frontend`                                                 | not started |
| `IF-MED-05` | Weekly broken-embed link detector (`<= 7 d`)                                      | Phase 4  | `common/scheduler`, `profile-catalogue`                    | not started |
| `IF-MED-06` | WebP/AVIF derivatives (`<= 200 KB` at `800 px`) + responsive `srcset`             | Phase 4  | `providers/storage`, `profile-catalogue`                   | not started |
| `IF-MED-07` | Strip EXIF GPS metadata from all uploaded images                                  | Phase 4  | `profile-catalogue`                                        | not started |
| `IF-NOT-01` | Delivery SLA targets (in-app <= 5 s, email <= 60 s, SMS <= 30 s)                  | Phase 1d | `common/notifications`, `providers/email`, `providers/sms` | not started |
| `IF-NOT-02` | User per-event notification channel preferences (mandatory security/legal)        | Phase 4  | `common/notifications`                                     | not started |
| `IF-NOT-03` | TRAI DLT-registered SMS templates; zero UDID or contact data in SMS               | Phase 4  | `providers/sms`                                            | not started |
| `IF-NOT-04` | 3x exponential retry then flag undeliverable & fall back to in-app                | Phase 4  | `common/notifications`                                     | not started |
| `IF-NOT-05` | Accessible semantic HTML + plain-text emails with image alt text                  | Phase 4  | `providers/email`                                          | not started |

---

## 5. Non-Functional Requirements (`NFR`)

| ID            | Summary                                                                                          | Phase    | Module                                         | Status      |
| :------------ | :----------------------------------------------------------------------------------------------- | :------- | :--------------------------------------------- | :---------- |
| `NFR-ACC-01`  | WCAG 2.1 AA conformance (target 2.2 AA), 0 critical/serious axe violations in CI                 | Phase 1e | `frontend`, `tests/a11y`                       | not started |
| `NFR-ACC-02`  | P0 flows verified on NVDA+Firefox, JAWS+Chrome, VoiceOver+Safari, TalkBack+Chrome (`ACC-T2`)     | Phase 5  | `tests/a11y`                                   | not started |
| `NFR-ACC-03`  | Full keyboard operability, `>= 2 px` `3:1` focus indicator, skip link, zero traps                | Phase 1e | `frontend`, `tests/a11y`                       | not started |
| `NFR-ACC-04`  | Semantic landmarks, heading hierarchy, WAI-ARIA 1.2                                              | Phase 1c | `frontend`                                     | not started |
| `NFR-ACC-05`  | OS voice dictation compatibility; visible labels match accessible names                          | Phase 1e | `frontend`                                     | not started |
| `NFR-ACC-06`  | Externalized ICU strings, UTF-8, 40% text expansion, RTL readiness, self-hosted Devanagari fonts | Phase 1c | `frontend/src/i18n`                            | not started |
| `NFR-ACC-07`  | Zero-code locale extensibility for 10 additional Indian languages                                | Phase 4  | `frontend/src/i18n`                            | not started |
| `NFR-ACC-08`  | User pause/extend/disable for time limits and moving content                                     | Phase 4  | `frontend`                                     | not started |
| `NFR-ACC-09`  | Single-pointer alternatives for gestures/drag-and-drop                                           | Phase 4  | `frontend`                                     | not started |
| `NFR-ACC-10`  | Accessibility Statement page & <= 5 working day feedback SLA                                     | Phase 5  | `frontend`                                     | not started |
| `NFR-ACC-11`  | Tagged PDF/UA exports                                                                            | Phase 5  | `backend`, `frontend`                          | not started |
| `NFR-SEC-01`  | TLS 1.2+/1.3, HSTS >= 1 year, no mixed content                                                   | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-SEC-02`  | AES-256 encryption at rest + envelope KMS rotation <= 12 months for UDID                         | Phase 2  | `providers/storage`, `docs/DEPLOYMENT-PLAN.md` | not started |
| `NFR-SEC-03`  | Private India-region UDID store; `<= 5 min` signed Admin URLs; audited views                     | Phase 1b | `providers/storage`, `seller-verification`     | not started |
| `NFR-SEC-04`  | Field-level encryption of UDID number/metadata + deterministic hash                              | Phase 2  | `seller-verification`                          | not started |
| `NFR-SEC-05`  | Disability data excluded from analytics exports, ads, and ML training                            | Phase 1b | `seller-verification`, `moderation-analytics`  | not started |
| `NFR-SEC-06`  | Itemized EN/HI DPDP consent notice & <= 2-click withdrawal                                       | Phase 2  | `identity-consent`, `frontend`                 | not started |
| `NFR-SEC-07`  | DPDP data-principal rights (access/correction/erasure <= 30 d, nominee)                          | Phase 2  | `identity-consent`, `moderation-analytics`     | not started |
| `NFR-SEC-08`  | Account deletion: 30-day soft delete then hard delete; pseudonymized audit                       | Phase 2  | `identity-consent`, `common/scheduler`         | not started |
| `NFR-SEC-09`  | DPDP breach response runbook & <= 4 h containment drill                                          | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-SEC-10`  | Anti-scraping throttles, honeypots, `robots.txt` disallow contact paths                          | Phase 4  | `common/rate-limit`, `frontend/public`         | not started |
| `NFR-SEC-11`  | OWASP ASVS L2, CSP, X-Frame-Options, Referrer-Policy, CSRF, parameterized SQL                    | Phase 5  | `backend`, `docs/DEPLOYMENT-PLAN.md`           | not started |
| `NFR-SEC-12`  | Upload content magic-byte check, size limits, AV scan, re-encoding, random keys                  | Phase 3  | `providers/malware-scan`, `providers/storage`  | not started |
| `NFR-SEC-13`  | Secrets in managed vault; zero secrets in code; JIT/MFA prod access                              | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-SEC-14`  | UDID viewer restricted to Reviewer/SuperAdmin; watermarked download deterrence                   | Phase 1b | `seller-verification`, `frontend`              | not started |
| `NFR-SEC-15`  | India-region data residency & cross-border transfer compliance                                   | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-SEC-16`  | Grievance Officer contact & <= 24 h ack / <= 15 d IT Rules SLA                                   | Phase 5  | `moderation-analytics`, `frontend`             | not started |
| `NFR-PERF-01` | 4G page load LCP <= 2.5 s (p75), TTFB <= 600 ms (p95)                                            | Phase 5  | `frontend`, `backend`                          | not started |
| `NFR-PERF-02` | 3G-class page load LCP <= 5 s (p75)                                                              | Phase 5  | `frontend`, `backend`                          | not started |
| `NFR-PERF-03` | Search API <= 400 ms (p95), <= 1 s (p99) at 500 concurrent / 10k listings                        | Phase 5  | `search-discovery`                             | not started |
| `NFR-PERF-04` | Read API (profile/listing) <= 300 ms (p95)                                                       | Phase 5  | `profile-catalogue`                            | not started |
| `NFR-PERF-05` | Write API (inquiry submit/accept) <= 500 ms (p95)                                                | Phase 5  | `inquiry-visibility`                           | not started |
| `NFR-PERF-06` | Initial JS payload <= 200 KB gzip/route; CLS <= 0.1; INP <= 200 ms                               | Phase 5  | `frontend`                                     | not started |
| `NFR-PERF-07` | Async image derivative processing <= 10 s for 10 MB upload                                       | Phase 4  | `profile-catalogue`, `providers/storage`       | not started |
| `NFR-PERF-08` | Mobile app cold start <= 3 s                                                                     | Deferred | N/A (`AM-01`)                                  | deferred    |
| `NFR-REL-01`  | >= 99.9% monthly availability                                                                    | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-REL-02`  | Multi-AZ DB backups (RPO <= 15 min, RTO <= 4 h) & quarterly restore drill                        | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-REL-03`  | HTTP 5xx <= 0.1% daily error rate                                                                | Phase 5  | `backend`                                      | not started |
| `NFR-REL-04`  | Graceful degradation (SMS/email -> in-app; search -> DB fallback)                                | Phase 4  | `common/notifications`, `search-discovery`     | not started |
| `NFR-REL-05`  | Structured logs, metrics, tracing & <= 5 min SLO breach alert                                    | Phase 5  | `backend`, `docs/DEPLOYMENT-PLAN.md`           | not started |
| `NFR-SCL-01`  | Year-1 capacity (100k users, 10k Sellers, 100k listings, 20k inquiries/mo)                       | Phase 5  | All                                            | not started |
| `NFR-SCL-02`  | Peak load (50 req/s sustained, 200 req/s 5-min burst)                                            | Phase 5  | All                                            | not started |
| `NFR-SCL-03`  | Stateless horizontal scaling at CPU > 60%                                                        | Phase 5  | `backend`                                      | not started |
| `NFR-SCL-04`  | Capacity plan for 5 TB media and 50 GB relational DB                                             | Phase 5  | `docs/DEPLOYMENT-PLAN.md`                      | not started |
| `NFR-SCL-05`  | CDN >= 90% image cache hit ratio & >= 60% byte reduction                                         | Phase 4  | `providers/storage`                            | not started |
| `NFR-AUD-01`  | Audit entry persisted <= 1 s inside action transaction                                           | Phase 1a | `common/audit`                                 | prototype   |
| `NFR-MNT-01`  | Unit coverage >= 80%, 0 critical static findings, OpenAPI 3.x contract                           | Phase 1e | All (`@fastify/swagger`, CI)                   | not started |

---

## 6. Logical Data Model (`DM`)

| ID       | Summary                                                                       | Phase    | Module                                                   | Status      |
| :------- | :---------------------------------------------------------------------------- | :------- | :------------------------------------------------------- | :---------- |
| `DM-USR` | Users table (UUIDv7, role, auth, buyer type, status, language, consent)       | Phase 1a | `identity-consent`, `migrations`                         | prototype   |
| `DM-SLP` | SellerProfiles table (verification state, profile, privacy, guardian fields)  | Phase 1b | `seller-verification`, `profile-catalogue`, `migrations` | not started |
| `DM-UDV` | UDIDVerifications table (attempts, encrypted/hashed ID, object key, decision) | Phase 1b | `seller-verification`, `migrations`                      | not started |
| `DM-LST` | Listings table (Product/Service, price modes, FSSAI, FTS vector)              | Phase 1c | `profile-catalogue`, `search-discovery`, `migrations`    | not started |
| `DM-INQ` | Inquiries table (need type, encrypted snapshot, state, expiry, reveal TTL)    | Phase 1d | `inquiry-visibility`, `migrations`                       | not started |
| `DM-RPT` | Reports table (target, reason, priority, status, SLA timestamps)              | Phase 3  | `moderation-analytics`, `migrations`                     | not started |
| `DM-AUD` | AuditLogs table (monotonic ID, actor, on_behalf_of, hashes, IP, request ID)   | Phase 1a | `common/audit`, `migrations`                             | prototype   |

---

## 7. Risk Mitigation Matrix (`RK`)

| ID      | Summary                                                                           | Phase    | Module                                        | Status      |
| :------ | :-------------------------------------------------------------------------------- | :------- | :-------------------------------------------- | :---------- |
| `RK-01` | Blurry/low-res UDID upload pre-checks & ILLEGIBLE rejection flow                  | Phase 3  | `seller-verification`                         | not started |
| `RK-02` | Forged/borrowed UDID fraud checks & second-reviewer rule                          | Phase 3  | `seller-verification`, `moderation-analytics` | not started |
| `RK-03` | Duplicate UDID submission queued for reviewer resolution                          | Phase 1b | `seller-verification`                         | not started |
| `RK-04` | Temporary UDID expiry reminders, hiding, and inquiry expiry handling              | Phase 3  | `common/scheduler`, `seller-verification`     | not started |
| `RK-05` | Late UDID renewal restores prior listing states without data loss                 | Phase 3  | `seller-verification`, `profile-catalogue`    | not started |
| `RK-06` | Buyer spam caps, content screening, Seller block & auto-suspend                   | Phase 4  | `inquiry-visibility`                          | not started |
| `RK-07` | Buyer harassment P1 SLA, lexicon, instant block, gated reveal                     | Phase 3  | `inquiry-visibility`, `moderation-analytics`  | not started |
| `RK-08` | Revealed contact misuse audit, report & revocation                                | Phase 4  | `inquiry-visibility`, `moderation-analytics`  | not started |
| `RK-09` | Anti-scraping gating, 30/day reveal cap, bot & honeypot controls                  | Phase 4  | `inquiry-visibility`, `common/rate-limit`     | not started |
| `RK-10` | Unanswered inquiry reminders, 7d expiry, private Seller response rate             | Phase 1d | `inquiry-visibility`, `common/scheduler`      | not started |
| `RK-11` | Assisted operation, Hindi UI, accessible UX for digital literacy barriers         | Phase 2  | `identity-consent`, `frontend`                | not started |
| `RK-12` | Guardian misuse guardrails (audit actor/on_behalf_of, UDID lock, revoke)          | Phase 2  | `identity-consent`, `common/audit`            | not started |
| `RK-13` | Offline dispute disclaimers, Terms notice, safe-dealing guide & report flow       | Phase 1c | `frontend`, `moderation-analytics`            | not started |
| `RK-14` | Non-guaranteed quality/food-safety wording ("Seller-declared" FSSAI & badge text) | Phase 1c | `profile-catalogue`, `frontend`               | not started |
| `RK-15` | Food safety P1 report priority & immediate listing hide                           | Phase 3  | `moderation-analytics`                        | not started |
| `RK-16` | UDID document isolation, encryption, short signed URLs, watermarking, audit       | Phase 1b | `providers/storage`, `seller-verification`    | not started |
| `RK-17` | Never expose disability type/UDID publicly; Verified badge only                   | Phase 1b | `seller-verification`, `profile-catalogue`    | not started |
| `RK-18` | Admin verification backlog SLA markers, escalation & staffing metric              | Phase 3  | `seller-verification`, `moderation-analytics` | not started |
| `RK-19` | Portfolio screening, report & IT Rules takedown workflow                          | Phase 3  | `moderation-analytics`, `profile-catalogue`   | not started |
| `RK-20` | Allow-listed sandboxed embeds & weekly broken-link checker                        | Phase 4  | `profile-catalogue`, `common/scheduler`       | not started |
| `RK-21` | Cold start funnel tracking via Admin analytics & seeded categories                | Phase 3  | `moderation-analytics`                        | not started |
| `RK-22` | CI axe-core gate & release block on WCAG A/AA failures                            | Phase 1e | `tests/a11y`, `.github/workflows`             | not started |
| `RK-23` | Hindi native-speaker review & pseudo-localization checks                          | Phase 4  | `frontend/src/i18n`                           | not started |
| `RK-24` | DPDP consent ledger, erasure SLA & minor guardian-managed enforcement             | Phase 2  | `identity-consent`, `common/scheduler`        | not started |

---

## 8. Supplementary Cross-References (Non-Code SRS Sections)

| Reference                                               | Scope                                                                           | Phase    | Module / Doc                                           | Status            |
| :------------------------------------------------------ | :------------------------------------------------------------------------------ | :------- | :----------------------------------------------------- | :---------------- |
| Supporting Entity: `Categories`                         | Seeded Product/Service taxonomy (`PRODUCT`/`SERVICE`, `name_en`, `name_hi`)     | Phase 1c | `profile-catalogue`, `migrations`                      | not started       |
| Supporting Entity: `MediaAssets`                        | Uploaded image metadata, alt text, private/public object keys                   | Phase 1c | `profile-catalogue`, `providers/storage`, `migrations` | not started       |
| Supporting Entity: `ConsentRecords`                     | DPDP itemized consent grants and withdrawals                                    | Phase 1a | `identity-consent`, `migrations`                       | prototype         |
| Supporting Entity: `Notifications`                      | In-app notification inbox & email/SMS delivery state                            | Phase 1d | `common/notifications`, `migrations`                   | not started       |
| Supporting Entity: `SellerBlocks`                       | Seller-to-Buyer block pairs                                                     | Phase 3  | `inquiry-visibility`, `migrations`                     | not started       |
| Supporting Entity: `DataRequests`                       | DPDP Access / Correction / Erasure SLA tracker                                  | Phase 2  | `identity-consent`, `migrations`                       | not started       |
| Amendments `AM-01`..`AM-05`                             | Authoritative PO overrides (PWA v1, manual UDID, minor draft, 2+ Admins, stack) | Phase 0+ | `docs/SRS-AMENDMENTS.md`                               | done (documented) |
| Constraints `C-01`..`C-07` & Assumptions `A-01`..`A-06` | Legal compliance & baseline assumptions                                         | Phase 0+ | `docs/SRS.md`                                          | done (documented) |
